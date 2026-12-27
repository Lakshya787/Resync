export default function Card({
  children,
  title,
  description,
  footer,
  variant = "default",
  loading = false,
  onClick,
  className = "",
  bgColor = "bg-background",
}) {
  const baseStyle = `${bgColor} rounded-xl p-5 transition-all duration-200`;
  const hoverStyle = onClick
    ? "cursor-pointer hover:-translate-y-0.5 hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    : "";

  const variants = {
    default: "border border-border",
    active: "border-2 border-primary",
    danger: "border-2 border-error",
  };
  const variantClass = variants[variant] || variants.default;

  const handleKeyDown = (e) => {
    if (!onClick) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onClick(e);
    }
  };

  return (
    <div
      onClick={onClick}
      onKeyDown={onClick ? handleKeyDown : undefined}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      className={`${baseStyle} ${variantClass} ${hoverStyle} ${className}`}
    >
      {loading ? (
        <div className="animate-pulse space-y-4">
          <div className="h-4 bg-muted rounded w-1/2"></div>
          <div className="h-3 bg-muted rounded w-3/4"></div>
          <div className="h-3 bg-muted rounded w-2/3"></div>
        </div>
      ) : (
        <>
          {title && (
            <h3 className="text-xl font-bold mb-3 tracking-tight">
              {title}
            </h3>
          )}

          {description && (
            <p className="text-foreground/80 text-sm mb-4">
              {description}
            </p>
          )}

          {children}

          {footer && (
            <div className="mt-6 pt-4 border-t-2 border-border text-sm">
              {footer}
            </div>
          )}
        </>
      )}
    </div>
  );
}