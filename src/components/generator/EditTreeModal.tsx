import { useMemo, useState } from 'react';
import { GitBranch, X } from 'lucide-react';

import { buildEditTree, type EditTreeNode } from '../../lib/editTree';
import type { GenerationHistoryEntry } from '../../types/session';
import { formatDateTime } from '../../utils/dateUtils';
import { LazyImage } from '../common/LazyImage';

interface EditTreeModalProps {
  history: GenerationHistoryEntry[];
  entryId: string;
  /** 이 버전을 미리보기에 띄운다. 이후 수정은 여기서 갈라진다 */
  onOpenVersion: (entry: GenerationHistoryEntry) => void;
  onClose: () => void;
}

/** 편집 이력 트리. 구성은 gpt_image_playground(MIT)의 편집 이력 화면을 참고했다. */
export function EditTreeModal({ history, entryId, onOpenVersion, onClose }: EditTreeModalProps) {
  const tree = useMemo(() => buildEditTree(history, entryId), [history, entryId]);
  const [selectedId, setSelectedId] = useState(entryId);
  const selected = history.find((e) => e.id === selectedId);
  if (!tree || !selected) return null;

  const renderNode = ({ entry, children }: EditTreeNode) => (
    <li key={entry.id}>
      <button
        onClick={() => setSelectedId(entry.id)}
        className={`w-full flex items-center gap-3 p-2 rounded-lg border text-left transition-colors ${
          entry.id === selectedId ? 'border-purple-500 bg-purple-50' : 'border-transparent hover:bg-gray-100'
        }`}
      >
        <LazyImage src={entry.imageBase64} alt="" className="w-12 h-12 flex-shrink-0 rounded object-cover bg-gray-100" />
        <span className="min-w-0">
          <span className="block text-sm text-gray-800 truncate">{entry.editInstruction ?? '처음 생성한 이미지'}</span>
          <span className="block text-xs text-gray-500">
            {formatDateTime(entry.timestamp)}
            {entry.id === entryId && ' · 현재'}
          </span>
        </span>
      </button>
      {children.length > 0 && <ul className="ml-6 pl-3 border-l-2 border-gray-200">{children.map(renderNode)}</ul>}
    </li>
  );

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-6">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl h-[80vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-3 border-b border-gray-200">
          <h2 className="flex items-center gap-2 text-lg font-bold text-gray-800">
            <GitBranch size={20} className="text-purple-600" /> 편집 이력
          </h2>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-lg" title="닫기">
            <X size={20} />
          </button>
        </div>
        <div className="flex-1 flex min-h-0">
          <div className="flex-1 min-w-0 flex flex-col bg-gray-100">
            <div className="flex-1 min-h-0 p-6 flex items-center justify-center">
              <LazyImage src={selected.imageBase64} alt="선택한 버전" className="max-w-full max-h-full object-contain" />
            </div>
            <div className="p-4 bg-white border-t border-gray-200 flex items-center gap-4">
              <p className="flex-1 max-h-20 overflow-y-auto text-sm text-gray-700 whitespace-pre-wrap">
                {selected.editInstruction ?? selected.additionalPrompt ?? '처음 생성한 이미지'}
              </p>
              <button
                onClick={() => onOpenVersion(selected)}
                className="flex-shrink-0 px-4 py-2 rounded-lg text-sm font-semibold bg-purple-600 hover:bg-purple-700 text-white"
              >
                이 버전 열기
              </button>
            </div>
          </div>
          <ul className="w-96 overflow-auto border-l border-gray-200 p-3">{renderNode(tree)}</ul>
        </div>
      </div>
    </div>
  );
}
