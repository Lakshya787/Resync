import { Link } from "react-router-dom";
import ResyncLogo from "../components/ResyncLogo";

export default function Landing() {
  return (
    <div className="min-h-screen font-sans text-foreground">

      {/* HERO SECTION - Blue Block */}
      <section className="relative bg-primary text-white min-h-[90vh] flex flex-col overflow-hidden pb-12 lg:pb-0">
        
        {/* Geometric Background Decorations */}
        <div className="absolute top-[-10%] right-[-5%] w-96 h-96 bg-white/10 rounded-full pointer-events-none" />
        <div className="absolute bottom-[10%] left-[-10%] w-64 h-64 bg-white/10 rotate-45 pointer-events-none" />

        {/* NAVBAR */}
        <nav aria-label="Landing navigation" className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:h-24 flex flex-wrap justify-between items-center gap-3">
          <Link
            to="/"
            className="hover:scale-105 transition-transform duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-md"
          >
            <ResyncLogo size="lg" />
          </Link>

          <div className="flex flex-wrap gap-4 sm:gap-8 font-bold uppercase tracking-wider items-center text-xs sm:text-sm">
            <Link to="/about" className="hover:text-blue-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-sm">
              About
            </Link>
            <Link to="/login" className="hover:text-blue-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-sm">
              Login
            </Link>
            <Link
              to="/register"
              className="bg-white text-primary px-3 sm:px-6 h-10 sm:h-12 flex items-center rounded-md hover:bg-gray-100 hover:scale-105 transition-all duration-200 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              Get Started
            </Link>
          </div>
        </nav>

        {/* HERO CONTENT */}
        <div className="relative z-10 flex-1 flex items-center py-8 sm:py-12">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 w-full grid lg:grid-cols-2 gap-10 lg:gap-16 items-center">
            <div>
              <h1 className="text-4xl sm:text-5xl lg:text-7xl font-extrabold leading-none mb-6 sm:mb-8 tracking-tighter">
                Stop Planning.
                <br />
                Start Executing.
              </h1>

              <p className="text-lg sm:text-xl lg:text-2xl font-medium mb-8 sm:mb-10 max-w-lg leading-snug">
                One goal. One step. No roadmap. No overwhelm.
                Resync forces structured execution through controlled progression.
              </p>

              <div className="flex flex-wrap gap-3 sm:gap-4">
                <Link
                  to="/register"
                  className="inline-flex items-center justify-center font-semibold rounded-md transition-all duration-200 uppercase tracking-wider bg-white text-primary hover:bg-gray-100 hover:scale-105 text-base sm:text-lg h-14 sm:h-16 px-8 sm:w-48 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-primary"
                >
                  START NOW
                </Link>
                <Link
                  to="/login"
                  className="inline-flex items-center justify-center font-semibold rounded-md transition-all duration-200 uppercase tracking-wider text-white border-4 border-white hover:bg-white hover:text-primary text-base sm:text-lg h-14 sm:h-16 px-6 sm:w-32 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-primary"
                >
                  LOGIN
                </Link>
              </div>
            </div>

            {/* Poster Graphic Representation */}
            <div className="relative rounded-lg bg-white p-6 sm:p-12 lg:p-16 text-gray-900 flex flex-col gap-5 sm:gap-6 lg:rotate-1 hover:rotate-0 transition-transform duration-300 transform-gpu shadow-none">
              <div className="hidden sm:block absolute top-0 right-0 w-32 h-32 bg-accent -mt-8 -mr-8 rounded-full z-[-1]" />
              <div className="hidden sm:block absolute bottom-0 left-0 w-24 h-24 bg-secondary -mb-6 -ml-6" />
              
              <div className="text-xl sm:text-2xl font-bold uppercase tracking-tighter">The System</div>
              
              <div className="flex flex-col gap-3 sm:gap-4 text-base sm:text-lg font-medium">
                <div className="bg-gray-100 p-4 rounded-md">1. Choose Goal</div>
                <div className="text-primary text-center font-bold text-2xl">↓</div>
                <div className="bg-gray-100 p-4 rounded-md">2. Get One Step</div>
                <div className="text-primary text-center font-bold text-2xl">↓</div>
                <div className="bg-gray-100 p-4 rounded-md">3. Execute Step</div>
                <div className="text-primary text-center font-bold text-2xl">↓</div>
                <div className="bg-primary text-white p-4 rounded-md font-bold text-lg sm:text-xl uppercase text-center sm:transform sm:scale-105">Unlock Next Step</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FINAL CTA - Amber Block */}
      <section className="bg-accent py-20 sm:py-32 px-4 sm:px-6 text-center text-gray-900 flex flex-col items-center justify-center relative overflow-hidden">
        <div className="absolute top-[-50%] left-1/4 w-full h-full bg-white/10 rounded-full blur-[1px] pointer-events-none" />
        
        <h2 className="text-3xl sm:text-4xl md:text-5xl font-extrabold mb-8 sm:mb-10 tracking-tighter relative z-10 max-w-3xl">
          READY TO STOP CONSUMING AND START BUILDING?
        </h2>

        <Link
          to="/register"
          className="relative z-10 inline-flex items-center justify-center font-semibold uppercase tracking-wider transition-all duration-200 bg-slate-900 text-white hover:bg-slate-800 hover:scale-105 text-lg sm:text-xl h-16 sm:h-20 px-8 sm:px-12 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
        >
          START YOUR FIRST STEP
        </Link>
      </section>

    </div>
  );
}