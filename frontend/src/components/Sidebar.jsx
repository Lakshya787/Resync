import { NavLink, Link } from "react-router-dom";
import { useState, useEffect } from "react";
import { LayoutDashboard, Target, ListChecks, CheckSquare, Folder, Calendar, Map, Settings, Menu, Video, Trophy, Moon, Sun, LogOut } from "lucide-react";

export default function Sidebar() {

  const [expanded, setExpanded] = useState(true);
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
  }, []);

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
    "flex items-center gap-3 rounded-md px-3 py-3 text-sm font-semibold transition-all duration-200";

  const active =
    "bg-primary text-white scale-[1.02]";

  const inactive =
    "text-foreground/70 hover:text-foreground hover:bg-muted";

  const navItems = [
    { name: "Dashboard", path: "/home", icon: LayoutDashboard },
    { name: "Goal", path: "/goal", icon: Target },
    { name: "Active Step", path: "/step", icon: ListChecks },
    { name: "Action", path: "/action", icon: CheckSquare },
    { name: "Projects", path: "/project", icon: Folder },

    // productivity features
    { name: "Calendar", path: "/calendar", icon: Calendar },
    { name: "Roadmap", path: "/roadmap", icon: Map },
    { name: "Video Study", path: "/video-study", icon: Video }, // NEW
    { name: "Watch History", path: "/quiz-history", icon: Trophy },

    // system
    { name: "Settings", path: "/settings", icon: Settings }
  ];

  return (
    <aside
      className={`${
        expanded ? "w-64" : "w-20"
      } bg-background border-r-2 border-border p-4 flex flex-col transition-all duration-300`}
    >

      {/* HEADER */}
      <div className="flex items-center justify-between mb-8">

        {expanded && (
          <div className="flex items-center gap-2">
            <img src="/Icon.png" alt="Resync" className="w-8 h-8" />
            <span className="text-lg font-bold text-foreground uppercase tracking-wider">
              Resync
            </span>
          </div>
        )}

        <button
          onClick={() => setExpanded(!expanded)}
          className="text-foreground shrink-0 p-2 hover:bg-muted rounded-md transition-colors"
        >
          <Menu size={20} />
        </button>

      </div>

      {/* NAVIGATION */}
      <nav className="flex-1 space-y-2">

        {navItems.map((item) => {

          const Icon = item.icon;

          return (
            <NavLink
              key={item.path}
              to={item.path}
              title={!expanded ? item.name : ""}
              className={({ isActive }) =>
                `${base} ${isActive ? active : inactive}`
              }
            >

              <Icon size={20} strokeWidth={2.5} />

              {expanded && <span>{item.name}</span>}

            </NavLink>
          );

        })}

      </nav>

    {/* FOOTER */}
      <div className="pt-4 border-t-2 border-border flex flex-col gap-2">
        <button
          onClick={toggleTheme}
          className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm font-semibold transition-all duration-200 text-foreground/70 hover:text-foreground hover:bg-muted ${expanded ? "justify-start" : "justify-center"}`}
        >
          {isDark ? <Sun size={20} strokeWidth={2.5} /> : <Moon size={20} strokeWidth={2.5} />}
          {expanded && <span>{isDark ? "Light Mode" : "Dark Mode"}</span>}
        </button>

        <button
          onClick={async () => {
            try {
              await import('../Api.js').then(m => m.default.post('/auth/logout'));
            } catch (e) {
              console.error(e);
            }
            localStorage.removeItem("token");
            window.location.href = "/login";
          }}
          className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm font-semibold text-error/80 hover:text-error hover:bg-error/10 transition-all duration-200 uppercase tracking-widest ${expanded ? "justify-start" : "justify-center"}`}
        >
          <LogOut size={20} strokeWidth={2.5} />
          {expanded && <span>Logout</span>}
        </button>
      </div>

    </aside>
  );
}