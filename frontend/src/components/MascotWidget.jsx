import { useEffect, useState } from "react";
import { DotLottieReact } from '@lottiefiles/dotlottie-react';
import TalkingM from "../assets/TalkingM.lottie";
import api from "../Api";

export default function MascotWidget({ dashboard }) {
  const [dialogue, setDialogue] = useState("Hello! I'm your AI sidekick.");

  useEffect(() => {
    const fetchAndSetDialogue = async () => {
      // Pick random topic: 0 = weak topics, 1 = current action, 2 = current step
      const choice = Math.floor(Math.random() * 3);

      if (choice === 0) {
        try {
          const res = await api.get("/quiz/weaknesses");
          if (res.data.success && res.data.weakTopics && res.data.weakTopics.length > 0) {
            setDialogue(`You might want to review: ${res.data.weakTopics.join(", ")}`);
          } else {
            // Fallback to step if no weak topics
            setDialogue(dashboard?.activeStep ? `Your current step is: ${dashboard.activeStep.title}` : "You have no active steps right now. Start learning!");
          }
        } catch (err) {
          setDialogue("Keep up the great work! Let's hit our goals today.");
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
  }, [dashboard]);

  return (
    <div className="flex items-center gap-4">
      <div className="w-16 h-16 shrink-0 bg-background rounded-full border-4 border-primary p-1 shadow-md">
        <DotLottieReact
          src={TalkingM}
          loop
          autoplay
          className="w-full h-full object-contain"
        />
      </div>
      <div className="relative bg-background p-4 rounded-2xl border-4 border-primary text-sm font-extrabold text-foreground shadow-[4px_4px_0_0_#3B82F6] max-w-sm">
        {/* Little triangle for speech bubble */}
        <div className="absolute top-1/2 -left-4 -translate-y-1/2 w-0 h-0 border-y-[10px] border-y-transparent border-r-[12px] border-r-primary"></div>
        <div className="absolute top-1/2 -left-2 -translate-y-1/2 w-0 h-0 border-y-[8px] border-y-transparent border-r-[10px] border-r-background"></div>
        {dialogue}
      </div>
    </div>
  );
}
