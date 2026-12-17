export default function ResyncLogo({ size = "md" }) {
  const iconSizes = {
    sm: "w-8 h-8",
    md: "w-10 h-10",
    lg: "w-12 h-12",
  };
  const textSizes = {
    sm: "text-base",
    md: "text-lg",
    lg: "text-xl",
  };

  const iconClass = iconSizes[size] || iconSizes.md;
  const textClass = textSizes[size] || textSizes.md;

  return (
    <div className="flex items-center gap-3 group">
      <div className="relative flex justify-center items-center">
        <div className="absolute w-24 h-24 bg-[#38BDF8]/20 rounded-full blur-2xl group-hover:scale-110 transition pointer-events-none" />
        <img
          src="/Icon.png"
          alt="Resync Logo"
          className={`${iconClass} object-contain logo-rotate motion-reduce:animate-none relative z-10`}
        />
      </div>

      <span className={`font-semibold ${textClass}`}>
        Resync
      </span>
    </div>
  );
}