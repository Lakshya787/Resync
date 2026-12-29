import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";

import {
  RouterProvider,
  createBrowserRouter,
  createRoutesFromElements,
  Route,
} from "react-router-dom";

import DashboardLayout from "./layouts/DashboardLayout.jsx";
import PublicLayout from "./layouts/PublicLayout.jsx";

const Login = lazy(() => import("./pages/Login.jsx"));
const Register = lazy(() => import("./pages/Register.jsx"));
const Start = lazy(() => import("./pages/Start.jsx"));
const About = lazy(() => import("./pages/About.jsx"));

const Dashboard = lazy(() => import("./pages/Dashboard.jsx"));
const Step = lazy(() => import("./pages/Step.jsx"));
const Project = lazy(() => import("./pages/Project.jsx"));
const Goal = lazy(() => import("./pages/Goal.jsx"));
const Action = lazy(() => import("./pages/Action.jsx"));
const ActionCalendar = lazy(() => import("./pages/ActionCalendar.jsx"));
const Roadmap = lazy(() => import("./pages/Roadmap.jsx"));
const Settings = lazy(() => import("./pages/Settings.jsx"));
const VerifyEmailPage = lazy(() => import("./pages/VerifyEmail.jsx"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword.jsx"));
const ResetPassword = lazy(() => import("./pages/ResetPassword.jsx"));
const VideoStudy = lazy(() => import("./pages/VideoStudy.jsx"));
const QuizHistory = lazy(() => import("./pages/QuizHistory.jsx"));
const VideoViewer = lazy(() => import("./pages/VideoViewer.jsx"));
const Observability = lazy(() => import("./pages/Observability.jsx"));
const Onboarding = lazy(() => import("./pages/Onboarding.jsx"));
const NotFound = lazy(() => import("./pages/NotFound.jsx"));

const router = createBrowserRouter(
  createRoutesFromElements(
    <>
      {/* Public Pages */}
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route element={<PublicLayout />}>

        <Route path="/" element={<Start />} />
        <Route path="/about" element={<About />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />

      </Route>

      {/* App Pages */}
      <Route element={<DashboardLayout />}>

        <Route path="/home" element={<Dashboard />} />
        <Route path="/onboarding" element={<Onboarding />} />
        <Route path="/step" element={<Step />} />
        <Route path="/goal" element={<Goal />} />
        <Route path="/project" element={<Project />} />
        <Route path="/action" element={<Action />} />
        <Route path="/calendar" element={<ActionCalendar />} />
        <Route path="/roadmap" element={<Roadmap />} />
        <Route path="/settings" element={<Settings/>}/>
        <Route path="/video-study" element={<VideoStudy />} />
        <Route path="/quiz-history" element={<QuizHistory />} />
        <Route path="/viewer" element={<VideoViewer />} />
        <Route path="/observability" element={<Observability />} />
      </Route>

      <Route path="*" element={<NotFound />} />
    </>

  )
);

const pageFallback = (
  <div className="min-h-screen flex items-center justify-center bg-background text-foreground font-bold uppercase tracking-widest text-sm">
    Loading…
  </div>
);

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <Suspense fallback={pageFallback}>
      <RouterProvider router={router} />
    </Suspense>
  </StrictMode>
);