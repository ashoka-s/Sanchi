import React from 'react';

export const SanchiLogo: React.FC<{ size?: number }> = ({ size = 28 }) => (
  <svg width={size} height={size} viewBox="0 0 128 128" fill="none" aria-hidden="true">
    <rect width="128" height="128" rx="30" fill="#101820" />
    <rect x="8" y="8" width="112" height="112" rx="24" fill="#152230" stroke="#284158" strokeWidth="2" />
    <path
      d="M36 44C36 37.3726 41.3726 32 48 32H84C88.4183 32 92 35.5817 92 40V44H50C47.7909 44 46 45.7909 46 48C46 50.2091 47.7909 52 50 52H78C86.8366 52 94 59.1634 94 68C94 76.8366 86.8366 84 78 84H42C37.5817 84 34 80.4183 34 76V72H76C78.2091 72 80 70.2091 80 68C80 65.7909 78.2091 64 76 64H48C41.3726 64 36 58.6274 36 52V44Z"
      fill="#93C5FD"
    />
    <circle cx="88" cy="40" r="7" fill="#B5E48C" />
    <path d="M40 94H88" stroke="#4B7A3B" strokeWidth="5" strokeLinecap="round" />
  </svg>
);
