import { NavLink } from "react-router-dom";
import { useEffect, useState } from "react";
import { LayoutDashboard, Target, ListChecks, CheckSquare, Folder, Calendar, Map, Settings, Menu, X, Video, Trophy, Activity, Moon, Sun, LogOut } from "lucide-react";
import api, { clearCsrfToken } from "../Api.js";

export default function Sidebar() {

  const [expanded, setExpanded] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isDark, setIsDark] = useState(() =>
    document.documentElement.classList.contains("dark")
  );

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  const toggleTheme = () => {
    const root = document.documentElement;
    if (root.classList.contains("dark")) {
      root.classList.remove("dark");
      localStorage.setItem("theme", "light");
      setIsDark(false);
    } else {
      root.classList.add("dark");
      localStorage.setItem("theme", "dark");
      setIsDark(true);
    }
  };

  const base =
    "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

  const active =
    "bg-primary text-white shadow-xs";

  const inactive =
    "text-foreground/75 hover:text-foreground hover:bg-muted";

  const navItems = [
    { name: "Dashboard", path: "/home", icon: LayoutDashboard },
    { name: "Goal", path: "/goal", icon: Target },
    { name: "Active Step", path: "/step", icon: ListChecks },
    { name: "Action", path: "/action", icon: CheckSquare },
    { name: "Projects", path: "/project", icon: Folder },

    // productivity features
    { name: "Calendar", path: "/calendar", icon: Calendar },
    { name: "Roadmap", path: "/roadmap", icon: Map },
    { name: "Video Study", path: "/video-study", icon: Video },
    { name: "Watch History", path: "/quiz-history", icon: Trophy },

    // system
    { name: "AI Metrics", path: "/observability", icon: Activity },
    { name: "Settings", path: "/settings", icon: Settings }
  ];

  const showLabels = expanded || mobileOpen;
  const themeLabel = isDark ? "Light Mode" : "Dark Mode";

  return (
    <>
      {/* MOBILE TOP BAR */}
      <div className="flex md:hidden items-center justify-between px-4 py-3 border-b border-border bg-background shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <img src="/Icon.png" alt="Resync" className="w-7 h-7 shrink-0" />
          <span className="text-base font-bold text-foreground uppercase tracking-wider truncate">
            Resync
          </span>
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((open) => !open)}
          aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={mobileOpen}
          className="text-foreground p-2 hover:bg-muted rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {mobileOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>

      {/* MOBILE BACKDROP */}
      {mobileOpen && (
        <div
          aria-hidden="true"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 bg-black/50 z-30 md:hidden"
        />
      )}

      {/* SIDEBAR / MOBILE DRAWER */}
      <aside
        aria-label="Sidebar navigation"
        className={`fixed inset-y-0 left-0 z-40 h-dvh md:h-screen w-64 shrink-0 overflow-hidden md:static ${
          expanded ? "md:w-64" : "md:w-20"
        } ${
          mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        } bg-background border-r border-border p-4 flex flex-col transition-all duration-300`}
      >

        {/* HEADER */}
        <div className="flex items-center justify-between mb-6 shrink-0">

          {showLabels && (
            <div className="flex items-center gap-2 min-w-0">
              <img src="/Icon.png" alt="Resync" className="w-8 h-8 shrink-0" />
              <span className="text-lg font-bold text-foreground uppercase tracking-wider truncate">
                Resync
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            aria-label={expanded ? "Collapse sidebar" : "Expand sidebar"}
            aria-expanded={expanded}
            className="hidden md:inline-flex text-foreground shrink-0 p-2 hover:bg-muted rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Menu size={20} />
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="md:hidden text-foreground shrink-0 p-2 hover:bg-muted rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <X size={20} />
          </button>

        </div>

        {/* NAVIGATION */}
        <nav aria-label="Main menu" className="flex-1 min-h-0 space-y-1 overflow-y-auto overflow-x-hidden">

          {navItems.map((item) => {

            const Icon = item.icon;

            return (
              <NavLink
                key={item.path}
                to={item.path}
                aria-label={item.name}
                title={!showLabels ? item.name : undefined}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `${base} ${isActive ? active : inactive} ${showLabels ? "" : "justify-center"}`
                }
              >

                <Icon size={20} strokeWidth={2.5} aria-hidden="true" />

                {showLabels && <span>{item.name}</span>}

              </NavLink>
            );

          })}

        </nav>

        {/* FOOTER */}
        <div className="pt-3 mt-3 border-t border-border shrink-0 flex flex-col gap-1">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={themeLabel}
            title={!showLabels ? themeLabel : undefined}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors duration-150 text-foreground/75 hover:text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${showLabels ? "justify-start" : "justify-center"}`}
          >
            {isDark ? <Sun size={20} strokeWidth={2.5} aria-hidden="true" /> : <Moon size={20} strokeWidth={2.5} aria-hidden="true" />}
            {showLabels && <span>{themeLabel}</span>}
          </button>

          <button
            type="button"
            aria-label="Logout"
            title={!showLabels ? "Logout" : undefined}
            onClick={async () => {
              try {
                await api.post('/auth/logout');
              } catch (e) {
                console.error(e);
              }
              clearCsrfToken();
              window.location.href = "/login";
            }}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-semibold text-error hover:bg-error/10 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error ${showLabels ? "justify-start" : "justify-center"}`}
          >
            <LogOut size={20} strokeWidth={2.5} aria-hidden="true" />
            {showLabels && <span>Logout</span>}
          </button>
        </div>

      </aside>
    </>
  );
}