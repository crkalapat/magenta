import React from 'react';

interface BrandMarkProps {
  compact?: boolean;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ compact = false }) => {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
        style={{
          backgroundColor: 'var(--accent)',
          color: '#ffffff',
        }}
        aria-hidden="true"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <path
            d="M4.5 18.5V6.5C4.5 5.95 5.15 5.65 5.58 6.02L12 11.6L18.42 6.02C18.85 5.65 19.5 5.95 19.5 6.5V18.5"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      {!compact && (
        <span
          className="font-bold text-lg leading-none"
          style={{ color: 'var(--text-primary)' }}
        >
          Magenta
        </span>
      )}
    </div>
  );
};
