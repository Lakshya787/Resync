import { useEffect, useRef, useState } from "react";
import { DotLottieReact } from '@lottiefiles/dotlottie-react';
import TalkingM from "../assets/TalkingM.lottie";
import api from "../Api";

export default function MascotWidget({ dashboard }) {
  const [dialogue, setDialogue] = useState("Hello! I'm your AI sidekick.");
  const weakTopicsRef = useRef(null);
  const weaknessesFetchedRef = useRef(false);

  useEffect(() => {
    let active = true;

    const fetchAndSetDialogue = async () => {
      const choice = Math.floor(Math.random() * 3);

      if (choice === 0) {
        try {
          if (!weaknessesFetchedRef.current) {
            weaknessesFetchedRef.current = true;
            const res = await api.get("/quiz/weaknesses");
            weakTopicsRef.current =
              res.data.success && Array.isArray(res.data.weakTopics)
                ? res.data.weakTopics
                : [];
          }
          if (!active) return;

          if (weakTopicsRef.current && weakTopicsRef.current.length > 0) {
            setDialogue(`You might want to review: ${weakTopicsRef.current.join(", ")}`);
          } else {
            setDialogue(dashboard?.activeStep ? `Your current step is: ${dashboard.activeStep.title}` : "You have no active steps right now. Start learning!");
          }
        } catch {
          if (active) {
            setDialogue("Keep up the great work! Let's hit our goals today.");
          }
        }
      } else if (choice === 1) {
        if (dashboard?.currentAction) {
          setDialogue(`Current action: ${dashboard.currentAction.title}. Let's get it done!`);
        } else {
          setDialogue("All caught up on actions. Great job!");
        }
      } else {
        if (dashboard?.activeStep) {
          setDialogue(`Currently working on: ${dashboard.activeStep.title}. You got this!`);
        } else {
          setDialogue("Let's set a new goal to keep growing!");
        }
      }
    };

    fetchAndSetDialogue();

    return () => {
      active = false;
    };
  }, [dashboard]);

  return (
    <div className="flex items-center gap-3 min-w-0 flex-1">
      <div
        aria-hidden="true"
        className="w-12 h-12 shrink-0 bg-background rounded-full border border-border p-1 shadow-xs"
      >
        <DotLottieReact
          src={TalkingM}
          loop
          autoplay
          className="w-full h-full object-contain"
        />
      </div>
      <div className="relative bg-background px-4 py-3 rounded-xl border border-border text-sm font-medium text-foreground shadow-xs max-w-md min-w-0 break-words">
        {dialogue}
      </div>
    </div>
  );
}
