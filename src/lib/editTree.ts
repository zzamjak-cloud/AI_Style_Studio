import type { GenerationHistoryEntry } from '../types/session';

export interface EditTreeNode {
  entry: GenerationHistoryEntry;
  children: EditTreeNode[];
}

/**
 * `entryId` 가 속한 편집 이력 트리. 편집으로 이어진 항목이 없으면 null.
 * 부모가 히스토리에 없으면 그 항목을 뿌리로 본다.
 */
export function buildEditTree(history: GenerationHistoryEntry[], entryId: string): EditTreeNode | null {
  const byId = new Map(history.map((entry) => [entry.id, entry]));
  let root = byId.get(entryId);
  if (!root) return null;
  for (let parent = root; parent; parent = byId.get(parent.parentId ?? '')!) root = parent;

  const toNode = (entry: GenerationHistoryEntry): EditTreeNode => ({
    entry,
    children: history.filter((e) => e.parentId === entry.id).map(toNode),
  });
  const tree = toNode(root);
  return tree.children.length > 0 ? tree : null;
}

/** 편집 이력 트리에 속한 항목 ID (부모나 자식이 있는 것) */
export function collectEditTreeIds(history: GenerationHistoryEntry[]): Set<string> {
  const ids = new Set(history.map((e) => e.id));
  const linked = new Set<string>();
  for (const { id, parentId } of history) {
    if (parentId && ids.has(parentId)) linked.add(id).add(parentId);
  }
  return linked;
}
