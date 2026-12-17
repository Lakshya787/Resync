import { useSearchParams, useNavigate } from "react-router-dom";
import Button from "../components/Button.jsx";
import { ArrowLeft, ExternalLink, PlayCircle } from "lucide-react";

export default function VideoViewer() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  
  const videoUrl = searchParams.get("url") || "";
  let videoId = searchParams.get("v");

  if (!videoId && videoUrl) {
    try {
      const urlObj = new URL(videoUrl);
      if (urlObj.hostname.includes("youtube.com")) {
        if (urlObj.pathname === "/watch") {
          videoId = urlObj.searchParams.get("v");
        } else if (urlObj.pathname.startsWith("/embed/")) {
          videoId = urlObj.pathname.split("/")[2];
        }
      } else if (urlObj.hostname.includes("youtu.be")) {
        videoId = urlObj.pathname.slice(1);
      }
    } catch { /* ignore invalid URL */ }
  }

  return (
    <div className="p-4 md:p-8 max-w-6xl mx-auto h-full flex flex-col animate-fade-in">
      <header className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <button 
            onClick={() => navigate(-1)} 
            className="p-2 hover:bg-muted rounded-full transition-colors"
          >
            <ArrowLeft size={24} className="text-foreground" />
          </button>
          <div>
            <h1 className="text-3xl font-black text-foreground uppercase tracking-tighter">
              Video Viewer
            </h1>
            <p className="text-foreground/70 font-semibold text-sm">
              Watch your source material directly on Resync
            </p>
          </div>
        </div>
        
        {videoUrl && (
          <a href={videoUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-primary hover:underline font-bold text-sm uppercase tracking-wider">
            Open in YouTube <ExternalLink size={16} />
          </a>
        )}
      </header>

      <div className="flex-1 flex flex-col">
        {!videoId ? (
          <div className="flex-1 border-2 border-border border-dashed rounded-lg flex flex-col items-center justify-center p-12 text-center text-foreground/50">
            <PlayCircle size={48} className="mb-4 text-muted" />
            <p className="font-bold uppercase tracking-widest text-lg">No video selected</p>
            <p className="text-sm font-medium mt-2">Go to Quiz History to watch a source video.</p>
          </div>
        ) : (
          <div className="w-full aspect-video bg-black rounded-xl border-4 border-border overflow-hidden relative shadow-hard">
            <iframe
              className="absolute top-0 left-0 w-full h-full border-0"
              src={`https://www.youtube.com/embed/${videoId}?autoplay=1`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              title="YouTube Video Player"
            />
          </div>
        )}

        {videoId && (
          <div className="mt-8 flex justify-center">
            <Button onClick={() => navigate("/video-study")}>
              Go to Video Study to take a new quiz
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
