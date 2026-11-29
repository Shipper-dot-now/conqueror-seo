export function Avatar({
  src,
  alt,
  size = "md",
}: {
  src?: string | null;
  alt: string;
  size?: "sm" | "md" | "lg";
}) {
  const sizeClasses = {
    sm: "size-6",
    md: "size-8",
    lg: "size-10",
  };

  if (!src) {
    return (
      <div
        className={`${sizeClasses[size]} rounded-full bg-base-300 flex items-center justify-center text-xs font-semibold text-base-content/60 shrink-0`}
      >
        {alt.charAt(0).toUpperCase()}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className={`${sizeClasses[size]} rounded-full object-cover shrink-0`}
    />
  );
}
