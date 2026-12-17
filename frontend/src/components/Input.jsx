import { forwardRef, useId } from "react";

const Input = forwardRef(({ className = "", error, id, "aria-describedby": ariaDescribedBy, ...props }, ref) => {
  const generatedId = useId();
  const inputId = id || generatedId;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [ariaDescribedBy, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className="relative w-full">
      <input
        ref={ref}
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={`w-full h-14 bg-muted text-foreground px-4 rounded-md outline-none transition-all duration-200 
          focus:bg-background focus:border-2 focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/40 placeholder:text-foreground/50
          ${error ? "border-2 border-error" : "border-0"} 
          ${className}`}
        {...props}
      />
      {error && (
        <p id={errorId} className="text-error text-xs font-bold mt-1 uppercase tracking-wide">
          {error}
        </p>
      )}
    </div>
  );
});

Input.displayName = "Input";
export default Input;
