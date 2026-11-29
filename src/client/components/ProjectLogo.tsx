import { Globe } from "lucide-react";
import { useFavicon } from "@/client/hooks/useFavicon";

export function ProjectLogo({
  domain,
  size = "md",
  showBorder = true,
}: {
  domain?: string | null;
  size?: "sm" | "md" | "lg";
  showBorder?: boolean;
}) {
  const { data, isLoading } = useFavicon(domain);

  const sizeClasses = {
    sm: "size-4",
    md: "size-5",
    lg: "size-8",
  };

  const iconSizes = {
    sm: "size-2.5",
    md: "size-3",
    lg: "size-5",
  };

  const hoverClasses =
    "transition-all duration-200 hover:scale-110 hover:shadow-md";

  if (!domain) {
    return (
      <div
        className={`${sizeClasses[size]} rounded-md shrink-0 flex items-center justify-center bg-base-300 ${hoverClasses}`}
      >
        <Globe className={`${iconSizes[size]} text-base-content/60`} />
      </div>
    );
  }

  if (isLoading) {
    return (
      <div
        className={`${sizeClasses[size]} rounded-md animate-pulse shrink-0 bg-base-300`}
      />
    );
  }

  if (!data?.logoUrl) {
    return (
      <div
        className={`${sizeClasses[size]} rounded-md shrink-0 bg-base-300 ${hoverClasses}`}
      />
    );
  }

  return (
    <div
      className={`${sizeClasses[size]} rounded-md shrink-0 overflow-hidden flex items-center justify-center bg-base-300 ${hoverClasses} ${
        showBorder ? "ring-1 ring-base-content/10" : ""
      }`}
    >
      <img
        src={data.logoUrl}
        alt="Project logo"
        className="w-full h-full object-contain p-0.5"
        loading="lazy"
      />
    </div>
  );
}
