import { useEffect, useMemo, useState } from 'react';
import { Download, FolderOpen, X } from 'lucide-react';
import { openPath } from '@tauri-apps/plugin-opener';

import { removeColorBackground } from '../../lib/imageTools/colorKey';
import { splitSheet, splitSheetBySprite } from '../../lib/imageTools/spriteSheet';
import { logger } from '../../lib/logger';
import { loadRgbaImage, toDataUrl, type RgbaImage } from '../../lib/pixelart/pixelate';
import { TRANSPARENT_BACKGROUND_CAPABLE_SESSIONS } from '../../lib/prompts/sessionPrompts';
import {
  convertToSvg,
  getAiBgStatus,
  installAiBg,
  nameSprites,
  removeBackgroundWithAi,
  saveAtlas,
  savePngToSession,
  saveSprites,
  saveSvgToSession,
  type AiBgModelId,
  type AiBgStatus,
} from '../../lib/services/postProcessService';
import { getPixelArtGridInfo, type PixelArtGridLayout } from '../../types/pixelart';
import type { SessionType } from '../../types/session';

interface PostProcessModalProps {
  imageDataUrl: string;
  sessionName: string;
  sessionType: SessionType;
  grid: PixelArtGridLayout;
  onClose: () => void;
}

type Tab = 'background' | 'svg' | 'sheet';
type BackgroundMode = 'none' | 'color' | 'ai';

interface WorkImage {
  dataUrl: string;
  rgba: RgbaImage;
}

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'background', label: '배경 제거' },
  { id: 'svg', label: 'SVG 변환' },
  { id: 'sheet', label: '시트 분할·아틀라스' },
];

const BACKGROUND_MODES: Array<{ id: BackgroundMode; label: string; description: string }> = [
  { id: 'none', label: '원본 유지', description: '배경을 지우지 않습니다.' },
  { id: 'color', label: '단색 배경', description: '흰색 등 한 가지 색 배경에 정확합니다. 캐릭터·아이콘·로고·픽셀아트에 권장합니다.' },
  { id: 'ai', label: 'AI', description: '풍경 등 복잡한 배경에서 피사체를 분리합니다. 흰 배경에서는 피사체의 흰 부분까지 지울 수 있습니다.' },
];

const AI_MODELS: Record<AiBgModelId, string> = {
  'isnet-general': '범용 (ISNet)',
  'isnet-anime': '애니 캐릭터 1명 (ISNet Anime)',
  'birefnet-lite': '고품질·느림 (BiRefNet)',
};

const COLOR_LIMITS = [null, 8, 16, 32, 64] as const;
const ATLAS_PADDING = 2;

const CHECKERBOARD = {
  backgroundImage: 'repeating-conic-gradient(#d1d5db 0% 25%, #f3f4f6 0% 50%)',
  backgroundSize: '20px 20px',
};

const PRIMARY_BUTTON =
  'w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-purple-600 hover:bg-purple-700 text-white disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors';

const toMb = (bytes: number) => `${Math.round(bytes / 1024 / 1024)}MB`;
const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

function hasTransparentPixel(img: RgbaImage): boolean {
  for (let i = 3; i < img.data.length; i += 4) if (img.data[i] === 0) return true;
  return false;
}

/**
 * 생성 결과 후처리 모달. 배경 제거 결과가 SVG·시트 탭의 입력이 된다.
 * 원본과 히스토리는 바꾸지 않고 세션 폴더에 새 파일로만 저장한다.
 */
export function PostProcessModal({ imageDataUrl, sessionName, sessionType, grid, onClose }: PostProcessModalProps) {
  const isPixelArt = sessionType.startsWith('PIXELART_');
  const gridInfo = getPixelArtGridInfo(grid);

  const [tab, setTab] = useState<Tab>('background');
  const [source, setSource] = useState<WorkImage | null>(null);
  const [cutout, setCutout] = useState<WorkImage | null>(null);

  const [mode, setMode] = useState<BackgroundMode>('none');
  const [tolerance, setTolerance] = useState(8);
  const [removeEnclosed, setRemoveEnclosed] = useState(false);
  const [aiModel, setAiModel] = useState<AiBgModelId>('isnet-general');
  const [aiStatus, setAiStatus] = useState<AiBgStatus | null>(null);

  const [maxColors, setMaxColors] = useState<number | null>(32);
  const [filterSpeckle, setFilterSpeckle] = useState(isPixelArt ? 0 : 4);
  const [svg, setSvg] = useState<string | null>(null);

  const [cols, setCols] = useState(gridInfo.cols);
  const [rows, setRows] = useState(gridInfo.rows);
  const [bySprite, setBySprite] = useState(true);

  /** 진행 중인 작업 이름 (null = 대기) */
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedFolder, setSavedFolder] = useState<string | null>(null);

  const work = mode === 'none' ? source : cutout;
  const transparent = useMemo(() => (work ? hasTransparentPixel(work.rgba) : false), [work]);
  const aiReady = Boolean(aiStatus?.runtimeInstalled && aiStatus.models.find((m) => m.id === aiModel)?.installed);

  const fail = (context: string, e: unknown) => {
    logger.error(`❌ ${context} 실패:`, e);
    setError(`${context} 실패: ${errorMessage(e)}`);
  };

  /** 버튼 작업 공통 처리 — 겹쳐 실행되지 않게 busy 로 막는다 */
  const run = async (label: string, task: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    setSavedFolder(null);
    try {
      await task();
    } catch (e) {
      fail(label, e);
    } finally {
      setBusy(null);
    }
  };

  useEffect(() => {
    let cancelled = false;
    loadRgbaImage(imageDataUrl)
      .then((rgba) => {
        if (cancelled) return;
        setSource({ dataUrl: imageDataUrl, rgba });
        // 순백 배경을 요구하는 세션이고 아직 불투명하면 바로 단색 제거를 보여 준다
        if (TRANSPARENT_BACKGROUND_CAPABLE_SESSIONS.includes(sessionType) && !hasTransparentPixel(rgba)) setMode('color');
      })
      .catch((e) => !cancelled && fail('이미지 불러오기', e));
    getAiBgStatus()
      .then((status) => !cancelled && setAiStatus(status))
      .catch((e) => logger.error('❌ AI 배경 제거 상태 조회 실패:', e));
    return () => {
      cancelled = true;
    };
  }, [imageDataUrl, sessionType]);

  // 단색 배경 제거는 빨라서(1K 약 0.1초) 설정을 바꾸면 바로 다시 계산한다
  useEffect(() => {
    if (!source || mode !== 'color') return;
    const timer = setTimeout(() => {
      const rgba = removeColorBackground(source.rgba, { tolerance, hardEdge: isPixelArt, removeEnclosed });
      setCutout({ dataUrl: toDataUrl(rgba), rgba });
    }, 120);
    return () => clearTimeout(timer);
  }, [source, mode, tolerance, removeEnclosed, isPixelArt]);

  // 입력이나 옵션이 바뀌면 이전 SVG 는 더 이상 맞지 않는다
  useEffect(() => setSvg(null), [work, maxColors, filterSpeckle]);

  const svgUrl = useMemo(() => (svg ? URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })) : null), [svg]);
  useEffect(() => () => void (svgUrl && URL.revokeObjectURL(svgUrl)), [svgUrl]);

  const changeMode = (next: BackgroundMode) => {
    setMode(next);
    setCutout(null);
    setError(null);
  };

  const handleInstall = () =>
    run('AI 모델 다운로드', async () => {
      await installAiBg(aiModel, (p) =>
        setBusy(`${p.stage === 'runtime' ? '실행 환경' : '모델'} 다운로드 중 ${Math.floor((p.downloaded / p.total) * 100)}%`)
      );
      setAiStatus(await getAiBgStatus());
    });

  const handleAiRemove = () =>
    run('AI 배경 제거', async () => {
      const dataUrl = await removeBackgroundWithAi(imageDataUrl, aiModel);
      setCutout({ dataUrl, rgba: await loadRgbaImage(dataUrl) });
    });

  const buildSprites = () => {
    if (!work) throw new Error('이미지가 준비되지 않았습니다.');
    return nameSprites((transparent && bySprite ? splitSheetBySprite : splitSheet)(work.rgba, cols, rows));
  };

  const downloadSize = aiStatus
    ? (aiStatus.runtimeInstalled ? 0 : aiStatus.runtimeSizeBytes) +
      (aiStatus.models.find((m) => m.id === aiModel)?.sizeBytes ?? 0)
    : 0;

  const preview = tab === 'svg' && svgUrl ? svgUrl : (work ?? source)?.dataUrl;

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-6">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl h-[85vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-3 border-b border-gray-200">
          <h2 className="text-lg font-bold text-gray-800">후처리</h2>
          <button onClick={onClose} disabled={busy !== null} className="p-2 hover:bg-gray-100 rounded-lg disabled:opacity-40" title="닫기">
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 flex min-h-0">
          {/* 미리보기 */}
          <div className="flex-1 min-w-0 p-6 flex items-center justify-center bg-gray-100">
            {preview && (
              <div className="relative max-w-full max-h-full flex" style={CHECKERBOARD}>
                <img src={preview} alt="후처리 미리보기" className="max-w-full max-h-[calc(85vh-110px)] object-contain" />
                {tab === 'sheet' && (
                  <div
                    className="absolute inset-0 pointer-events-none grid"
                    style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, gridTemplateRows: `repeat(${rows}, 1fr)` }}
                  >
                    {Array.from({ length: cols * rows }, (_, i) => (
                      <div key={i} className="border border-purple-500/60" />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 설정 */}
          <div className="w-80 border-l border-gray-200 flex flex-col">
            <div className="flex border-b border-gray-200">
              {TABS.map(({ id, label }) => (
                <button
                  key={id}
                  onClick={() => setTab(id)}
                  className={`flex-1 px-2 py-3 text-xs font-semibold border-b-2 transition-colors ${
                    tab === id ? 'border-purple-600 text-purple-700' : 'border-transparent text-gray-500 hover:text-gray-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 text-sm text-gray-700">
              {tab === 'background' && (
                <>
                  <div className="space-y-2">
                    {BACKGROUND_MODES.map(({ id, label, description }) => (
                      <label
                        key={id}
                        className={`block p-3 rounded-lg border cursor-pointer ${mode === id ? 'border-purple-500 bg-purple-50' : 'border-gray-200'}`}
                      >
                        <input type="radio" name="background-mode" className="mr-2" checked={mode === id} disabled={busy !== null} onChange={() => changeMode(id)} />
                        <span className="font-semibold">{label}</span>
                        <p className="mt-1 text-xs text-gray-500">{description}</p>
                      </label>
                    ))}
                  </div>

                  {mode === 'color' && (
                    <>
                      <label className="block">
                        <span className="flex justify-between">
                          허용 오차 <span>{tolerance}</span>
                        </span>
                        <input type="range" min={1} max={40} value={tolerance} onChange={(e) => setTolerance(Number(e.target.value))} className="w-full" />
                      </label>
                      <label className="flex items-start gap-2">
                        <input type="checkbox" className="mt-1" checked={removeEnclosed} onChange={(e) => setRemoveEnclosed(e.target.checked)} />
                        <span>
                          안쪽 구멍도 제거
                          <span className="block text-xs text-gray-500">손잡이·고리 안쪽을 지웁니다. 눈 흰자나 흰 옷도 지워질 수 있습니다.</span>
                        </span>
                      </label>
                    </>
                  )}

                  {mode === 'ai' &&
                    (aiStatus?.unsupportedReason ? (
                      <p className="text-red-600">{aiStatus.unsupportedReason}</p>
                    ) : (
                      <>
                        <select
                          value={aiModel}
                          disabled={busy !== null}
                          onChange={(e) => {
                            setAiModel(e.target.value as AiBgModelId);
                            setCutout(null);
                          }}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                        >
                          {Object.entries(AI_MODELS).map(([id, label]) => (
                            <option key={id} value={id}>
                              {label}
                            </option>
                          ))}
                        </select>
                        {aiReady ? (
                          <button onClick={handleAiRemove} disabled={busy !== null || !source} className={PRIMARY_BUTTON}>
                            AI로 배경 제거
                          </button>
                        ) : (
                          <button onClick={handleInstall} disabled={busy !== null || !aiStatus} className={PRIMARY_BUTTON}>
                            모델 다운로드 ({toMb(downloadSize)})
                          </button>
                        )}
                        <p className="text-xs text-gray-500">이 PC에서 처리하며 API 비용이 들지 않습니다. QuickFolder에서 받은 모델은 함께 씁니다.</p>
                      </>
                    ))}

                  <button
                    onClick={() => run('PNG 저장', async () => setSavedFolder(await savePngToSession(sessionName, cutout!.dataUrl)))}
                    disabled={busy !== null || mode === 'none' || !cutout}
                    className={PRIMARY_BUTTON}
                  >
                    <Download size={16} /> 투명 PNG 저장
                  </button>
                </>
              )}

              {tab === 'svg' && (
                <>
                  <p className="text-xs text-gray-500">로고·아이콘처럼 색면이 단순한 그림에 적합합니다. 질감이 많은 그림은 파일이 커집니다.</p>
                  <label className="block">
                    색 수
                    <select
                      value={maxColors ?? ''}
                      onChange={(e) => setMaxColors(e.target.value ? Number(e.target.value) : null)}
                      className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg"
                    >
                      {COLOR_LIMITS.map((n) => (
                        <option key={n ?? 'none'} value={n ?? ''}>
                          {n ? `${n}색` : '제한 없음'}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="flex justify-between">
                      작은 얼룩 제거 <span>{filterSpeckle}px</span>
                    </span>
                    <input type="range" min={0} max={16} value={filterSpeckle} onChange={(e) => setFilterSpeckle(Number(e.target.value))} className="w-full" />
                  </label>
                  <button
                    onClick={() =>
                      run('SVG 변환', async () => setSvg(await convertToSvg(work!.dataUrl, work!.rgba, { pixel: isPixelArt, maxColors, filterSpeckle })))
                    }
                    disabled={busy !== null || !work}
                    className={PRIMARY_BUTTON}
                  >
                    SVG로 변환
                  </button>
                  {svg && (
                    <>
                      <p className="text-xs text-gray-500">
                        {Math.ceil(svg.length / 1024).toLocaleString()}KB · 도형 {(svg.match(/<path/g)?.length ?? 0).toLocaleString()}개
                      </p>
                      <button
                        onClick={() => run('SVG 저장', async () => setSavedFolder(await saveSvgToSession(sessionName, svg)))}
                        disabled={busy !== null}
                        className={PRIMARY_BUTTON}
                      >
                        <Download size={16} /> SVG 저장
                      </button>
                    </>
                  )}
                </>
              )}

              {tab === 'sheet' && (
                <>
                  <div className="flex gap-3">
                    {([['열', cols, setCols], ['행', rows, setRows]] as const).map(([label, value, set]) => (
                      <label key={label} className="flex-1">
                        {label}
                        <input
                          type="number"
                          min={1}
                          max={16}
                          value={value}
                          onChange={(e) => set(Math.min(16, Math.max(1, Number(e.target.value) || 1)))}
                          className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg"
                        />
                      </label>
                    ))}
                  </div>
                  <label className={`flex items-start gap-2 ${transparent ? '' : 'opacity-50'}`}>
                    <input type="checkbox" className="mt-1" checked={transparent && bySprite} disabled={!transparent} onChange={(e) => setBySprite(e.target.checked)} />
                    <span>
                      칸을 넘은 부분도 함께 자르기
                      <span className="block text-xs text-gray-500">
                        {transparent ? '무기·이펙트가 옆 칸으로 넘어가도 잘리지 않습니다. 모든 셀 크기는 같게 맞춥니다.' : '배경을 먼저 제거하면 쓸 수 있습니다.'}
                      </span>
                    </span>
                  </label>
                  <button
                    onClick={() => run('개별 PNG 저장', async () => setSavedFolder(await saveSprites(sessionName, buildSprites())))}
                    disabled={busy !== null || !work}
                    className={PRIMARY_BUTTON}
                  >
                    <Download size={16} /> 개별 PNG 저장 ({cols * rows}장)
                  </button>
                  <button
                    onClick={() => run('아틀라스 저장', async () => setSavedFolder(await saveAtlas(sessionName, buildSprites(), ATLAS_PADDING)))}
                    disabled={busy !== null || !work}
                    className={PRIMARY_BUTTON}
                  >
                    <Download size={16} /> 아틀라스 저장 (PNG + JSON)
                  </button>
                  <p className="text-xs text-gray-500">아틀라스는 투명 여백을 잘라 모으고, 좌표를 TexturePacker JSON 형식으로 저장합니다.</p>
                </>
              )}
            </div>

            <div className="p-4 border-t border-gray-200 text-xs min-h-[3.5rem]">
              {busy ? (
                <p className="text-purple-700 font-medium">{busy}...</p>
              ) : error ? (
                <p className="text-red-600 break-words">{error}</p>
              ) : savedFolder ? (
                <button onClick={() => openPath(savedFolder).catch((e) => fail('폴더 열기', e))} className="flex items-center gap-2 text-green-700 font-medium hover:underline">
                  <FolderOpen size={16} /> 저장했습니다. 폴더 열기
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
