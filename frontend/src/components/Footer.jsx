import { Link } from "react-router-dom";

export default function Footer() {
  const linkClass =
    "hover:text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm";

  return (
    <footer className="px-4 sm:px-8 py-8 border-t-2 border-border text-sm font-bold tracking-wide bg-background text-foreground uppercase">
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
        {/* Left */}
        <p className="text-xs">
          © {new Date().getFullYear()} Resync. All rights reserved.
        </p>

        {/* Right */}
        <nav aria-label="Footer navigation" className="flex flex-wrap justify-center gap-6 sm:gap-8">
          <Link to="/" className={linkClass}>
            Home
          </Link>
          <Link to="/about" className={linkClass}>
            About
          </Link>
          <Link to="/login" className={linkClass}>
            Login
          </Link>
          <Link to="/register" className={linkClass}>
            Register
          </Link>
        </nav>
      </div>
    </footer>
  );
}
