import { useEffect, useState } from "react";
import api from "../Api";
import Button from "../components/Button";

export default function Roadmap() {
  const [dynamicSteps, setDynamicSteps] = useState([]);
  const [expectedSteps, setExpectedSteps] = useState([]);
  const [viewMode, setViewMode] = useState("dynamic"); // "dynamic" | "expected" | "compare"

  useEffect(() => {
    async function fetchRoadmapData() {
      try {
        const [historyRes, goalRes] = await Promise.all([
          api.get("/step/history").catch(() => ({ data: { data: [] } })),
          api.get("/goal/active").catch(() => ({ data: { data: null } }))
        ]);
        
        setDynamicSteps(historyRes.data.data || []);
        
        const activeGoalData = goalRes.data.data;
        if (activeGoalData && activeGoalData.goal && activeGoalData.goal.roadmap) {
          setExpectedSteps(activeGoalData.goal.roadmap);
        } else {
          setExpectedSteps([]);
        }
      } catch (err) {
        console.error(err);
      }
    }

    fetchRoadmapData();
  }, []);

  const renderTimeline = (steps, isExpected = false) => {
    if (!steps || steps.length === 0) {
      return (
        <div className="text-center text-foreground/50 font-bold uppercase tracking-widest mt-12">
          No steps found.
        </div>
      );
    }

    return (
      <div className="relative mt-12">
        <div className="absolute left-1/2 top-0 h-full w-2 bg-muted -translate-x-1/2 rounded-full overflow-hidden">
          <div className="absolute top-0 w-full h-[10%] bg-primary animate-pulse" />
        </div>

        {steps.map((step, index) => {
          const isLeft = index % 2 === 0;
          let statusColor = "bg-muted";
          let badgeColor = "bg-foreground text-white";

          if (!isExpected) {
            if (step.status === "completed") {
              statusColor = "bg-secondary";
              badgeColor = "bg-secondary text-white";
            }
            if (step.status === "active") {
              statusColor = "bg-accent";
              badgeColor = "bg-accent text-white";
            }
          } else {
            statusColor = "bg-primary";
            badgeColor = "bg-primary text-white";
          }

          const title = isExpected ? step.title : step.title;
          const description = isExpected ? step.description : step.description;
          const labelType = isExpected ? (step.difficulty || "STEP") : step.type;

          return (
            <div
              key={isExpected ? index : (step.stepId ?? index)}
              className={`relative flex items-center mb-12 ${
                isLeft ? "justify-start" : "justify-end"
              }`}
            >
              <div
                className={`w-5/12 p-6 rounded-lg transition-transform hover:-translate-y-1 ${
                  !isExpected && step.status === "completed"
                    ? "bg-secondary/10 border-4 border-secondary"
                    : !isExpected && step.status === "active"
                    ? "bg-accent/10 border-4 border-accent"
                    : isExpected
                    ? "bg-primary/5 border-4 border-primary"
                    : "bg-background border-4 border-muted"
                }`}
              >
                <div className="flex justify-between items-start mb-2 gap-4">
                  <h3 className="font-extrabold text-xl text-foreground capitalize">{title}</h3>
                  <span className={`px-2 py-1 text-[10px] font-bold uppercase tracking-widest rounded-md ${badgeColor}`}>
                    {isExpected ? `Step ${step.step_number || index + 1}` : step.status}
                  </span>
                </div>

                <p className="text-sm text-foreground/80 font-medium mb-4">
                  {description}
                </p>

                <div className="text-xs font-bold text-foreground/50 uppercase tracking-widest">
                  {isExpected ? "Difficulty" : "Type"}: {labelType}
                </div>

                {isExpected && step.concepts && step.concepts.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {step.concepts.map((concept, cIdx) => (
                      <span key={cIdx} className="text-[10px] font-bold uppercase tracking-widest px-2 py-1 bg-muted rounded-md text-foreground/70">
                        {concept}
                      </span>
                    ))}
                  </div>
                )}

                {!isExpected && step.completedAt && (
                  <div className="text-xs mt-3 font-bold text-secondary uppercase tracking-wider">
                    Completed: {new Date(step.completedAt).toLocaleDateString("en-IN", { timeZone: "UTC" })}
                  </div>
                )}
              </div>

              <div className={`absolute left-1/2 w-8 h-8 rounded-full border-4 border-background ${statusColor} transform -translate-x-1/2 shadow-none z-10`}></div>
            </div>
          );
        })}
      </div>
    );
  };

  const renderCompare = () => {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mt-12">
        <div className="border-4 border-border rounded-xl p-6 bg-muted/30">
          <h3 className="text-2xl font-extrabold text-primary mb-6 text-center uppercase tracking-tight">Expected Roadmap</h3>
          <div className="space-y-6">
            {expectedSteps.length === 0 ? (
              <p className="text-center font-bold text-foreground/50 uppercase tracking-widest">No expected roadmap</p>
            ) : (
              expectedSteps.map((step, idx) => (
                <div key={idx} className="bg-background border-4 border-primary/50 p-4 rounded-lg shadow-sm">
                  <div className="flex justify-between items-start">
                    <h4 className="font-extrabold text-lg">{step.step_number || idx + 1}. {step.title}</h4>
                    <span className="text-[10px] bg-primary text-white font-bold uppercase px-2 py-1 rounded-md">
                      {step.difficulty}
                    </span>
                  </div>
                  <p className="text-sm text-foreground/70 mt-2">{step.description}</p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="border-4 border-border rounded-xl p-6 bg-muted/30">
          <h3 className="text-2xl font-extrabold text-accent mb-6 text-center uppercase tracking-tight">Dynamic Path Taken</h3>
          <div className="space-y-6">
            {dynamicSteps.length === 0 ? (
              <p className="text-center font-bold text-foreground/50 uppercase tracking-widest">No progress yet</p>
            ) : (
              dynamicSteps.map((step, idx) => (
                <div key={idx} className={`p-4 rounded-lg border-4 shadow-sm ${step.status === 'completed' ? 'bg-secondary/10 border-secondary' : step.status === 'active' ? 'bg-accent/10 border-accent' : 'bg-background border-muted'}`}>
                  <div className="flex justify-between items-start">
                    <h4 className="font-extrabold text-lg">{step.title}</h4>
                    <span className={`text-[10px] text-white font-bold uppercase px-2 py-1 rounded-md ${step.status === 'completed' ? 'bg-secondary' : step.status === 'active' ? 'bg-accent' : 'bg-foreground'}`}>
                      {step.status}
                    </span>
                  </div>
                  <p className="text-sm text-foreground/70 mt-2">{step.description}</p>
                  <p className="text-xs font-bold text-foreground/50 uppercase tracking-widest mt-3">Type: {step.type}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-6xl mx-auto py-12 px-6">
      <h2 className="text-4xl font-extrabold text-primary text-center mb-8 uppercase tracking-tighter">
        Learning Roadmap
      </h2>

      {/* TABS */}
      <div className="flex flex-wrap justify-center gap-4 mb-8">
        <button
          onClick={() => setViewMode("dynamic")}
          className={`px-6 py-3 font-extrabold uppercase tracking-widest border-4 rounded-xl transition-all ${
            viewMode === "dynamic" 
              ? "bg-accent/20 border-accent text-accent" 
              : "bg-background border-border hover:border-accent/50 text-foreground/70"
          }`}
        >
          Dynamic Path
        </button>
        <button
          onClick={() => setViewMode("expected")}
          className={`px-6 py-3 font-extrabold uppercase tracking-widest border-4 rounded-xl transition-all ${
            viewMode === "expected" 
              ? "bg-primary/20 border-primary text-primary" 
              : "bg-background border-border hover:border-primary/50 text-foreground/70"
          }`}
        >
          Expected Roadmap
        </button>
        <button
          onClick={() => setViewMode("compare")}
          className={`px-6 py-3 font-extrabold uppercase tracking-widest border-4 rounded-xl transition-all ${
            viewMode === "compare" 
              ? "bg-foreground text-background border-foreground" 
              : "bg-background border-border hover:border-foreground/50 text-foreground/70"
          }`}
        >
          Side-by-Side
        </button>
      </div>

      {viewMode === "dynamic" && renderTimeline(dynamicSteps, false)}
      {viewMode === "expected" && renderTimeline(expectedSteps, true)}
      {viewMode === "compare" && renderCompare()}

    </div>
  );
}