import { Trash2, AlertTriangle } from 'lucide-react';
import {
  AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle,
  AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction,
} from '@/components/ui/alert-dialog';
import type { FileRow } from '@/api/types';

export interface DeleteModalProps {
  files: FileRow[];
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteModal({ files, onCancel, onConfirm }: DeleteModalProps) {
  const n = files.length;
  const shown = files.slice(0, 5);
  const more = n - shown.length;

  return (
    <AlertDialog open onOpenChange={(open) => { if (!open) onCancel(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <div className="flex items-center gap-3">
            <div className="modal-ico"><AlertTriangle size={20} /></div>
            <AlertDialogTitle>Confirm Deletion</AlertDialogTitle>
          </div>
          <AlertDialogDescription>
            You are marking <b>{n.toLocaleString()} file{n === 1 ? '' : 's'}</b> as confirmed delete
            candidates. These will be permanently deleted when you run the delete script.{' '}
            <b>This cannot be undone.</b>
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="px-5">
          <div className="del-list">
            {shown.map((f) => (
              <div className="del-item" key={f.id}>
                <span className="di"><Trash2 size={12} /></span>
                <span className="dpath" title={f.originalPath}>{f.originalPath}</span>
              </div>
            ))}
            {more > 0 && (
              <div className="del-more">…and {more.toLocaleString()} more file{more === 1 ? '' : 's'}</div>
            )}
          </div>
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel onClick={onCancel}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className="bg-[var(--danger)] text-white hover:brightness-110"
            onClick={onConfirm}
          >
            <Trash2 size={14} />Confirm Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
