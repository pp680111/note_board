import React, { useEffect, useRef, useState } from 'react';
import { Link2, X } from 'lucide-react';

interface NewLinkedCardModalProps {
  isOpen: boolean;
  defaultTitle: string;
  excerpt: string;
  onCancel: () => void;
  onConfirm: (title: string) => Promise<void> | void;
}

export const NewLinkedCardModal: React.FC<NewLinkedCardModalProps> = ({
  isOpen,
  defaultTitle,
  excerpt,
  onCancel,
  onConfirm
}) => {
  const [title, setTitle] = useState(defaultTitle);
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTitle(defaultTitle);
      setSubmitting(false);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    }
  }, [isOpen, defaultTitle]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      await onConfirm(trimmed);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={onCancel}>
      <div className="modal-card" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-row">
            <Link2 size={16} />
            <span>新建关联卡片</span>
          </div>
          <button type="button" className="icon-btn" onClick={onCancel} aria-label="关闭">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body">
          <div className="modal-excerpt-box">
            <div className="modal-excerpt-label">关联文本摘录</div>
            <div className="modal-excerpt-text">{excerpt}</div>
          </div>

          <label className="modal-label">
            新卡片标题（同时作为 Markdown 文件名）
            <input
              ref={inputRef}
              type="text"
              className="modal-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="输入关联卡片标题..."
              onKeyDown={(e) => {
                if (e.key === 'Escape') onCancel();
              }}
            />
          </label>

          <div className="modal-actions">
            <button type="button" className="btn-secondary" onClick={onCancel}>
              取消
            </button>
            <button
              type="submit"
              className="btn-primary"
              disabled={!title.trim() || submitting}
            >
              {submitting ? '创建中...' : '创建并关联'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
