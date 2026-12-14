'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { ArchiveItem, ArchiveSearchResponse } from '@/types/archive';

export interface UseArchiveExplorerOptions {
  initialYear?: string;
  initialProject?: string;
  initialCategory?: string;
}

export function useArchiveExplorer(options?: UseArchiveExplorerOptions) {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [year, setYear] = useState(options?.initialYear || '2026년');
  const [project, setProject] = useState(options?.initialProject || 'ALL');
  const [category, setCategory] = useState(options?.initialCategory || 'ALL');
  const [imageCategory, setImageCategory] = useState('ALL');
  const [selectedId, setSelectedId] = useState<string>('');
  const [viewMode, setViewMode] = useState<'list' | 'gallery'>('list');

  const [data, setData] = useState<ArchiveSearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [deletingPath, setDeletingPath] = useState<string | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const dataRef = useRef<ArchiveSearchResponse | null>(null);
  dataRef.current = data;
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string, durationMs = 2800) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setActionToast(message);
    toastTimerRef.current = setTimeout(() => {
      setActionToast(null);
      toastTimerRef.current = null;
    }, durationMs);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Debounce search query by 180ms
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
    }, 180);
    return () => clearTimeout(timer);
  }, [query]);

  const fetchArchive = useCallback(
    async (clusterTargetId?: string) => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      try {
        const params = new URLSearchParams({
          q: debouncedQuery,
          year,
          project,
          category: viewMode === 'gallery' ? 'image' : category,
          imageCategory,
          limit: viewMode === 'gallery' ? '180' : '120',
        });
        if (clusterTargetId) {
          params.set('clusterFor', clusterTargetId);
        }

        const res = await fetch(`/api/archive?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error('Failed to fetch archive index');
        const json: ArchiveSearchResponse = await res.json();
        setData(json);
        if (!clusterTargetId && json.items.length > 0) {
          setSelectedId(json.items[0].id);
        }
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          console.error('[useArchiveExplorer] error:', err);
        }
      } finally {
        setLoading(false);
      }
    },
    [debouncedQuery, year, project, category, imageCategory, viewMode]
  );

  useEffect(() => {
    fetchArchive();
  }, [fetchArchive]);

  const selectItemForCluster = useCallback(
    (item: ArchiveItem) => {
      setSelectedId(item.id);
      fetchArchive(item.id);
    },
    [fetchArchive]
  );

  const openArchiveTarget = useCallback(async (relPath: string, mode: 'file' | 'folder') => {
    try {
      const safePath = relPath.replace(/%/g, '%25');
      const res = await fetch('/api/archive/open', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: safePath, mode }),
      });
      if (res.ok) {
        showToast(
          mode === 'folder'
            ? '윈도우 탐색기에서 해당 파일 위치를 열었습니다.'
            : '연결 프로그램으로 파일을 실행했습니다.',
          2600
        );
      } else {
        const errPayload = await res.json().catch(() => null);
        showToast(errPayload?.error || '파일 실행 요청에 실패했습니다.', 3200);
      }
    } catch (err) {
      console.error('[useArchiveExplorer] open error:', err);
      showToast('파일 실행 중 네트워크 오류가 발생했습니다.', 3200);
    }
  }, [showToast]);

  const deleteArchiveItem = useCallback(
    async (
      item: Pick<ArchiveItem, 'id' | 'relPath' | 'name'>
    ): Promise<{ ok: boolean; error?: string }> => {
      setDeletingPath(item.relPath);
      try {
        const safePath = item.relPath.replace(/%/g, '%25');
        const res = await fetch('/api/archive/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            path: safePath,
            id: item.id,
            confirm: true,
          }),
        });
        const payload = await res.json().catch(() => null);
        if (!res.ok) {
          const errorMsg = payload?.error || '파일 삭제 실패';
          showToast(errorMsg, 3600);
          return { ok: false, error: errorMsg };
        }

        const normTarget = item.relPath.replace(/\\/g, '/').toLowerCase();
        const isSamePath = (cand: ArchiveItem) =>
          cand.id === item.id || cand.relPath.replace(/\\/g, '/').toLowerCase() === normTarget;

        const currentData = dataRef.current;
        const nextRemaining = currentData
          ? currentData.items.filter((cand) => !isSamePath(cand))
          : [];
        const deletedWasSelected =
          selectedId === item.id ||
          Boolean(currentData?.cluster?.anchor && isSamePath(currentData.cluster.anchor));
        const nextClusterId = deletedWasSelected
          ? nextRemaining[0]?.id || undefined
          : selectedId || undefined;

        setData((prev) => {
          if (!prev) return prev;
          const remainingItems = prev.items.filter((cand) => !isSamePath(cand));
          const removedFromList = prev.items.length - remainingItems.length;
          const nextCluster =
            prev.cluster && !isSamePath(prev.cluster.anchor)
              ? {
                  ...prev.cluster,
                  docs: prev.cluster.docs.filter((d) => !isSamePath(d)),
                  sheets: prev.cluster.sheets.filter((s) => !isSamePath(s)),
                  images: prev.cluster.images.filter((img) => !isSamePath(img)),
                }
              : null;

          return {
            ...prev,
            totalIndexed:
              typeof payload?.totalIndexed === 'number'
                ? payload.totalIndexed
                : Math.max(0, prev.totalIndexed - Math.max(removedFromList, 1)),
            totalMatched: Math.max(0, prev.totalMatched - removedFromList),
            items: remainingItems,
            cluster: nextCluster,
          };
        });

        if (deletedWasSelected) {
          setSelectedId(nextClusterId || '');
        }

        showToast(
          payload?.alreadyMissingOnDisk
            ? '색인 정리 완료 (원본 없음)'
            : '휴지통 이동 · 색인 제외 완료',
          3000
        );

        await fetchArchive(nextClusterId);
        return { ok: true };
      } catch (err) {
        console.error('[useArchiveExplorer] delete error:', err);
        const errorMsg = '삭제 요청 네트워크 오류';
        showToast(errorMsg, 3600);
        return { ok: false, error: errorMsg };
      } finally {
        setDeletingPath(null);
      }
    },
    [fetchArchive, selectedId, showToast]
  );

  const triggerReindex = useCallback(async () => {
    setReindexing(true);
    try {
      const res = await fetch('/api/archive/open', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'reindex' }),
      });
      if (res.ok) {
        await fetchArchive(selectedId);
        showToast('마스터 아카이브 본문·사진 색인 최신화를 완료했습니다.', 3000);
      }
    } finally {
      setReindexing(false);
    }
  }, [fetchArchive, selectedId, showToast]);

  return {
    query,
    setQuery,
    year,
    setYear,
    project,
    setProject,
    category,
    setCategory,
    imageCategory,
    setImageCategory,
    viewMode,
    setViewMode,
    selectedId,
    selectItemForCluster,
    data,
    loading,
    reindexing,
    deletingPath,
    actionToast,
    openArchiveTarget,
    deleteArchiveItem,
    triggerReindex,
  };
}
