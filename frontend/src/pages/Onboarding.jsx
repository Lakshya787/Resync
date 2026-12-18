import { useRef, useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { DotLottieReact } from '@lottiefiles/dotlottie-react';
import api from "../Api";
import Button from "../components/Button";
import Card from "../components/Card";
import Input from "../components/Input";
import HappyM from "../assets/HappyM.lottie";
import TalkingM from "../assets/TalkingM.lottie";

export default function Onboarding() {
  const navigate = useNavigate();
  const outletContext = useOutletContext();
  const refreshDashboard = outletContext?.refreshDashboard;
  const [step, setStep] = useState(0); // 0 is Welcome step
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Form Data
  const [education, setEducation] = useState("");
  const [category, setCategory] = useState("");
  const [goalName, setGoalName] = useState("");
  const [description, setDescription] = useState("");
  const [pace, setPace] = useState("medium");
  const submittingRef = useRef(false);

  const handleNext = () => setStep((s) => s + 1);
  const handlePrev = () => setStep((s) => s - 1);

  const submitOnboarding = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setError(null);
    setLoading(true);

    try {
      // 1. Update user profile with education
      if (education.trim()) {
        await api.patch("/user/update-profile", { education: education.trim() });
      }

      // 2. Create their first goal
      await api.post("/goal/create", {
        name: goalName.trim(),
        category,
        description,
        pacePreference: pace,
      });

      // 3. Refresh layout dashboard state before navigating
      await refreshDashboard?.();

      // 4. Complete
      navigate("/home", { replace: true });
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.message || "Something went wrong during onboarding.");
      setLoading(false);
    } finally {
      submittingRef.current = false;
    }
  };

  const getMascotData = () => {
    if (loading) {
      return {
        lottie: TalkingM,
        dialogue: "Give me a moment... I'm crafting a personalized roadmap just for you!"
      };
    }
    switch(step) {
      case 0:
        return {
          lottie: HappyM,
          dialogue: "Welcome to Resync! I'm your AI sidekick. Let's set up your profile and create your first goal so you can start learning right away!"
        };
      case 1:
        return {
          lottie: TalkingM,
          dialogue: "First, tell me a bit about yourself. What's your current education level or professional status? This helps me tailor the perfect roadmap for you!"
        };
      case 2:
        return {
          lottie: TalkingM,
          dialogue: "Awesome! Now, what broad category fits your main goal? Are you trying to learn a skill, clear an exam, or advance your career?"
        };
      case 3:
        return {
          lottie: TalkingM,
          dialogue: "Great choice! Let's get specific. What exactly do you want to achieve? Don't worry, we'll break it down into manageable steps."
        };
      case 4:
        return {
          lottie: TalkingM,
          dialogue: "Almost done! How aggressively do you want to pursue this? Pick a pace that works for your schedule."
        };
      default:
        return { lottie: HappyM, dialogue: "Let's go!" };
    }
  };

  const mascotData = getMascotData();

  return (
    <div className="max-w-5xl mx-auto py-12 px-4 flex flex-col md:flex-row gap-8 items-center md:items-start min-h-[80vh]">
      
      {/* MASCOT SECTION */}
      <div className="w-full md:w-1/3 flex flex-col items-center sticky top-12">
        <div className="w-64 h-64 mb-4 relative">
          <DotLottieReact
            src={mascotData.lottie}
            loop
            autoplay
            className="w-full h-full object-contain drop-shadow-xl"
          />
        </div>
        
        {/* Dialogue Box */}
        <div className="relative bg-background border-4 border-primary rounded-2xl p-6 shadow-lg w-full">
          {/* Arrow pointing up */}
          <div className="absolute -top-4 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[16px] border-l-transparent border-b-[16px] border-b-primary border-r-[16px] border-r-transparent"></div>
          <div className="absolute -top-3 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[12px] border-l-transparent border-b-[12px] border-b-background border-r-[12px] border-r-transparent"></div>
          
          <p className="text-foreground font-bold text-lg leading-relaxed text-center">
            "{mascotData.dialogue}"
          </p>
        </div>
      </div>

      {/* FORM SECTION */}
      <div className="w-full md:w-2/3">
        <Card bgColor="bg-background" className="border-4 border-primary w-full h-full">
          <h1 className="text-3xl font-extrabold uppercase tracking-tight text-center mb-8">
            {step === 0 ? "Let's Get Started" : "Your Profile"}
          </h1>

        {/* PROGRESS BAR */}
        {step > 0 && (
          <div className="w-full bg-muted rounded-full h-3 mb-8 overflow-hidden">
            <div
              className="bg-primary h-full transition-all duration-300 ease-in-out"
              style={{ width: `${(step / 4) * 100}%` }}
            ></div>
          </div>
        )}

        {error && (
          <div className="bg-error/20 text-error font-bold p-4 rounded-md mb-6 uppercase tracking-wider text-sm border-2 border-error">
            {error}
          </div>
        )}

        {/* STEP 0: Welcome */}
        {step === 0 && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 flex flex-col items-center text-center">
            <p className="text-foreground/70 font-bold text-lg mb-4">
              We're so glad you're here. Let's set up your profile and your first goal. It will only take a minute!
            </p>
            <Button onClick={handleNext} className="w-full max-w-xs text-lg py-4">LET'S GO!</Button>
          </div>
        )}

        {/* STEP 1: Education */}
        {step === 1 && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4">
            <div>
              <h2 className="text-2xl font-extrabold uppercase mb-2">Education / Status</h2>
              <p className="text-foreground/70 font-medium">
                e.g., High School, College Student, Working Professional
              </p>
            </div>
            
            <Input
              placeholder="Your current status..."
              value={education}
              maxLength={100}
              onChange={(e) => setEducation(e.target.value)}
            />

            <div className="flex justify-between pt-4">
              <Button onClick={handlePrev} variant="outline">BACK</Button>
              <Button onClick={handleNext} disabled={!education.trim()}>NEXT STEP</Button>
            </div>
          </div>
        )}

        {/* STEP 2: Goal Category */}
        {step === 2 && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4">
            <div>
              <h2 className="text-2xl font-extrabold uppercase mb-2">What is your primary goal?</h2>
              <p className="text-foreground/70 font-medium">
                Select the broad category that best fits what you want to achieve right now.
              </p>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {["skill", "exam", "career"].map((cat) => (
                <button
                  key={cat}
                  onClick={() => {
                    setCategory(cat);
                    handleNext();
                  }}
                  className={`p-6 border-4 rounded-xl font-extrabold uppercase tracking-widest transition-all ${
                    category === cat 
                      ? "border-primary bg-primary/10 text-primary" 
                      : "border-border bg-muted hover:border-primary/50"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="flex justify-between pt-4">
              <Button onClick={handlePrev} variant="outline">BACK</Button>
            </div>
          </div>
        )}

        {/* STEP 3: Goal Details */}
        {step === 3 && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4">
            <div>
              <h2 className="text-2xl font-extrabold uppercase mb-2">Define your goal</h2>
              <p className="text-foreground/70 font-medium">
                Be specific. A well-defined goal is easier to achieve.
              </p>
            </div>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-bold uppercase tracking-widest text-foreground/60 mb-1">Goal Title</label>
                <Input
                  placeholder="e.g. Master ReactJS, Clear UPSC Prelims, Become Data Scientist"
                  value={goalName}
                  onChange={(e) => setGoalName(e.target.value)}
                />
              </div>

              <div>
                <label className="block text-sm font-bold uppercase tracking-widest text-foreground/60 mb-1">Why is this important? (Optional)</label>
                <textarea
                  className="w-full p-4 rounded-md bg-muted border-2 border-border text-foreground focus:border-primary outline-none resize-none h-32"
                  placeholder="A short description of your motivation..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
            </div>

            <div className="flex justify-between pt-4">
              <Button onClick={handlePrev} variant="outline">BACK</Button>
              <Button onClick={handleNext} disabled={!goalName.trim()}>NEXT STEP</Button>
            </div>
          </div>
        )}

        {/* STEP 4: Pace & Finalize */}
        {step === 4 && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4">
            <div>
              <h2 className="text-2xl font-extrabold uppercase mb-2">Set your pace</h2>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                { id: "slow", label: "Slow", desc: "Casual learning" },
                { id: "medium", label: "Medium", desc: "Consistent effort" },
                { id: "fast", label: "Fast", desc: "Intense focus" },
              ].map((p) => (
                <button
                  key={p.id}
                  onClick={() => setPace(p.id)}
                  className={`p-4 border-4 rounded-xl text-left transition-all ${
                    pace === p.id 
                      ? "border-primary bg-primary/10" 
                      : "border-border bg-muted hover:border-primary/50"
                  }`}
                >
                  <div className="font-extrabold uppercase tracking-widest mb-1">{p.label}</div>
                  <div className="text-xs font-medium text-foreground/60">{p.desc}</div>
                </button>
              ))}
            </div>

            <div className="flex justify-between pt-8">
              <Button onClick={handlePrev} variant="outline" disabled={loading}>BACK</Button>
              <Button onClick={submitOnboarding} variant="primary" disabled={loading}>
                {loading ? "GENERATING ROADMAP..." : "GENERATE ROADMAP"}
              </Button>
            </div>
            {loading && (
              <div className="text-center mt-4">
                <p className="text-primary font-bold uppercase tracking-wider animate-pulse text-sm">
                  This might take up to 30 seconds as AI creates your personalized roadmap...
                </p>
              </div>
            )}
          </div>
        )}
        </Card>
      </div>
    </div>
  );
}
