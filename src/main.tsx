import { MotionConfig } from "motion/react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { Fallback } from "./Fallback.tsx";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <MotionConfig reducedMotion="user">
    <Fallback>
      <App />
    </Fallback>
  </MotionConfig>,
);
