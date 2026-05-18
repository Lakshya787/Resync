import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import api from "../Api";
import Button from "../components/Button";
import Card from "../components/Card";
import Input from "../components/Input";

export default function Onboarding() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Form Data
  const [education, setEducation] = useState("");
  const [category, setCategory] = useState("");
  const [goalName, setGoalName] = useState("");
  const [description, setDescription] = useState("");
  const [pace, setPace] = useState("medium");

  const handleNext = () => setStep((s) => s + 1);
  const handlePrev = () => setStep((s) => s - 1);

  const submitOnboarding = async () => {
    setError(null);
    setLoading(true);

    try {
      // 1. Update user profile with education
      if (education.trim()) {
        await api.patch("/user/update-profile", { education });
      }

      // 2. Create their first goal
      await api.post("/goal/create", {
        name: goalName.trim(),
        category,
        description,
        pacePreference: pace,
      });

      // 3. Complete
      navigate("/home", { replace: true });
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.message || "Something went wrong during onboarding.");
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto py-12 px-4">
      <Card bgColor="bg-background" className="border-4 border-primary">
        <h1 className="text-3xl font-extrabold uppercase tracking-tight text-center mb-8">
          Welcome to Resync
        </h1>

        {/* PROGRESS BAR */}
        <div className="w-full bg-muted rounded-full h-3 mb-8 overflow-hidden">
          <div
            className="bg-primary h-full transition-all duration-300 ease-in-out"
            style={{ width: `${(step / 4) * 100}%` }}
          ></div>
        </div>

        {error && (
          <div className="bg-error/20 text-error font-bold p-4 rounded-md mb-6 uppercase tracking-wider text-sm border-2 border-error">
            {error}
          </div>
        )}

        {/* STEP 1: Education */}
        {step === 1 && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4">
            <div>
              <h2 className="text-2xl font-extrabold uppercase mb-2">Tell us about yourself</h2>
              <p className="text-foreground/70 font-medium">
                What is your current education level or professional status? This helps us tailor your roadmap.
              </p>
            </div>
            
            <Input
              placeholder="e.g. High School, College Student, Working Professional"
              value={education}
              onChange={(e) => setEducation(e.target.value)}
            />

            <div className="flex justify-end pt-4">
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
              <p className="text-foreground/70 font-medium">
                How aggressively do you want to pursue this goal?
              </p>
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
  );
}
