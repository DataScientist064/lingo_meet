interface BrandMarkProps {
  size?: number;
}

export function BrandMark({size = 32}: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="36" height="36" rx="10" fill="#E2EEE0" />
      <path
        d="M8.5 14.5C8.5 12.8431 9.84315 11.5 11.5 11.5H19.5C21.1569 11.5 22.5 12.8431 22.5 14.5V21.5C22.5 23.1569 21.1569 24.5 19.5 24.5H11.5C9.84315 24.5 8.5 23.1569 8.5 21.5V14.5Z"
        fill="#395E3A"
      />
      <path
        d="M23.5 15.6L27.9 12.9C28.56 12.5 29.4 12.98 29.4 13.75V22.25C29.4 23.02 28.56 23.5 27.9 23.1L23.5 20.4V15.6Z"
        fill="#D98258"
      />
      <circle cx="13.5" cy="16.5" r="1.8" fill="#FCE9DC" />
    </svg>
  );
}
