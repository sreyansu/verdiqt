"use client";

import React from "react";

interface VerifiedBadgeProps {
  isVerified?: boolean | null;
  size?: "sm" | "md" | "lg";
  className?: string;
}

/**
 * Reusable Verdiqt Verified Badge.
 * Renders a blue trust badge with a white checkmark ONLY when `isVerified === true`.
 * Never renders any unverified, pending, or rejected indicator publicly.
 */
export default function VerifiedBadge({
  isVerified,
  size = "md",
  className = "",
}: VerifiedBadgeProps) {
  if (isVerified !== true) {
    return null;
  }

  const sizeMap = {
    sm: "w-4 h-4",
    md: "w-[18px] h-[18px]",
    lg: "w-5 h-5",
  };

  return (
    <span
      role="img"
      aria-label="Verified on Verdiqt"
      title="Verified on Verdiqt"
      className={`inline-flex items-center justify-center flex-shrink-0 align-middle select-none ${sizeMap[size]} ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full drop-shadow-2xs"
        aria-hidden="true"
      >
        {/* Original Verdiqt 8-point trust seal */}
        <path
          d="M12 1.5L14.6 3.5L17.9 3.1L19.1 6.2L22 7.8L21.3 11L23 13.8L20.6 16.1L20.8 19.4L17.6 20.3L15.8 23L12.6 22L9.4 23L7.6 20.3L4.4 19.4L4.6 16.1L2.2 13.8L3.9 11L3.2 7.8L6.1 6.2L7.3 3.1L10.6 3.5L12 1.5Z"
          fill="#1D9BF0"
        />
        <path
          d="M8.75 12.25L10.9 14.4L15.5 9.6"
          stroke="#FFFFFF"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
