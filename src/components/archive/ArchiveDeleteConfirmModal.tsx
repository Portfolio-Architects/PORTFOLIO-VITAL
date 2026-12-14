'use client';

import React from 'react';
import { AlertTriangle, Trash2, FolderOpen } from 'lucide-react';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { ArchiveItem } from '@/types/archive';

export interface ArchiveDeleteConfirmModalProps {
  item: ArchiveItem | null;
  deleting: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onConfirm: (item: ArchiveItem) => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

export function ArchiveDeleteConfirmModal({
  item,
  deleting,
  errorMessage,
  onClose,
  onConfirm,
}: ArchiveDeleteConfirmModalProps) {
  return (
    <Modal
      isOpen={Boolean(item)}
      onClose={() => {
        if (!deleting) onClose();
      }}
      title="파일 삭제"
      size="sm"
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={onClose}
            disabled={deleting}
            data-testid="cancel-archive-delete-btn"
          >
            취소
          </Button>
          <Button
            variant="danger"
            size="sm"
            disabled={!item || deleting}
            onClick={() => {
              if (item) onConfirm(item);
            }}
            data-testid="confirm-archive-delete-btn"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{deleting ? '삭제 중...' : '휴지통 이동'}</span>
          </Button>
        </div>
      }
    >
      {item && (
        <div className="flex flex-col gap-3.5 text-slate-800">
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50/80 border border-rose-200/80 text-rose-800">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <div className="text-xs font-semibold leading-relaxed">
              Windows 휴지통 이동 · 색인 즉시 제외
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col gap-1.5">
            <div className="text-sm font-bold text-slate-900 break-all leading-snug">
              {item.name}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 break-all">
              <FolderOpen className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              <span>{item.relPath}</span>
            </div>
            <div className="text-[11px] text-slate-500 font-mono tabular-nums pt-1 border-t border-slate-200/60">
              {item.year} · {item.date} · {formatFileSize(item.size)}
            </div>
          </div>

          <div className="text-[11px] text-slate-500">
            복구 · Windows 휴지통 복원 후 색인 갱신
          </div>

          {errorMessage && (
            <div
              role="alert"
              data-testid="archive-delete-error"
              className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700"
            >
              {errorMessage}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
