import { Link } from "react-router-dom";
import ResyncLogo from "./ResyncLogo";

export default function Navbar() {
  const linkClass =
    "text-foreground hover:text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm";

  return (
    <nav aria-label="Primary navigation" className="sticky top-0 z-50 border-b-2 border-border bg-background">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-20 flex items-center justify-between gap-4">

        {/* Logo */}
        <Link
          to="/"
          className="hover:scale-105 transition-transform duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-md"
        >
          <ResyncLogo size="md" />
        </Link>

        {/* Navigation */}
        <div className="flex items-center gap-4 sm:gap-8 text-xs sm:text-sm font-bold uppercase tracking-wider">

          <Link to="/about" className={linkClass}>
            About
          </Link>

          <Link to="/login" className={linkClass}>
            Login
          </Link>

          <Link
            to="/register"
            className="bg-primary text-white px-3 sm:px-6 h-10 sm:h-12 flex items-center rounded-md hover:bg-blue-600 hover:scale-105 transition-all duration-200 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            Get Started
          </Link>

        </div>
      </div>
    </nav>
  );
}