import { lazy } from "react";
import { createBrowserRouter, Navigate } from "react-router-dom";
import { AppShell } from "../layouts/AppShell";
import { AuthLayout } from "../layouts/AuthLayout";
import { NotFoundPage } from "../pages/NotFoundPage";
import { SettingsLayout } from "../pages/settings/SettingsLayout";
import { GuestOnly, RequireAuth } from "./guards";

const GuestPractice = lazy(() => import("../pages/guest/GuestPractice").then(module => ({ default: module.GuestPractice })));
const AdminPage = lazy(() => import("../pages/admin/AdminPage").then(module => ({ default: module.AdminPage })));
const LoginPage = lazy(() => import("../pages/auth/LoginPage").then((module) => ({ default: module.LoginPage })));
const RegisterPage = lazy(() => import("../pages/auth/RegisterPage").then((module) => ({ default: module.RegisterPage })));
const ForgotPasswordPage = lazy(() =>
  import("../pages/auth/ForgotPasswordPage").then((module) => ({ default: module.ForgotPasswordPage })),
);
const ResetPasswordPage = lazy(() => import("../pages/auth/ResetPasswordPage").then((module) => ({ default: module.ResetPasswordPage })));
const VerifyEmailPage = lazy(() => import("../pages/auth/VerifyEmailPage").then((module) => ({ default: module.VerifyEmailPage })));
const PointsPage = lazy(() => import("../pages/points/PointsPage").then(module => ({ default: module.PointsPage })));
const LibraryPage = lazy(() => import("../pages/library/LibraryPage").then(module => ({ default: module.LibraryPage })));
const FishPage = lazy(() => import("../pages/fish/FishPage").then(module => ({ default: module.FishPage })));
const HomePage = lazy(() => import("../pages/HomePage").then((module) => ({ default: module.HomePage })));
const ProfilePage = lazy(() => import("../pages/ProfilePage").then((module) => ({ default: module.ProfilePage })));
const SettingsSectionPage = lazy(() =>
  import("../pages/settings/SettingsSectionPage").then((module) => ({ default: module.SettingsSectionPage })),
);
const UpcomingPage = lazy(() => import("../pages/UpcomingPage").then((module) => ({ default: module.UpcomingPage })));
const SubjectsPage = lazy(() => import("../pages/learning/content").then((module) => ({ default: module.SubjectsPage })));
const SubjectDetailPage = lazy(() => import("../pages/learning/content").then((module) => ({ default: module.SubjectDetailPage })));
const QuestionsPage = lazy(() => import("../pages/learning/content").then((module) => ({ default: module.QuestionsPage })));
const QuestionEditorPage = lazy(() => import("../pages/learning/content").then((module) => ({ default: module.QuestionEditorPage })));
const QuestionImportPage = lazy(() => import("../pages/learning/content").then((module) => ({ default: module.QuestionImportPage })));
const PracticePage = lazy(() => import("../pages/learning/practice").then((module) => ({ default: module.PracticePage })));
const PracticeSessionPage = lazy(() => import("../pages/learning/practice").then((module) => ({ default: module.PracticeSessionPage })));
const WrongBookPage = lazy(() => import("../pages/learning/practice").then((module) => ({ default: module.WrongBookPage })));
const ExamsPage = lazy(() => import("../pages/learning/exams").then((module) => ({ default: module.ExamsPage })));
const ExamBuilderPage = lazy(() => import("../pages/learning/exams").then((module) => ({ default: module.ExamBuilderPage })));
const ExamSessionPage = lazy(() => import("../pages/learning/exams").then((module) => ({ default: module.ExamSessionPage })));
const ExamReportPage = lazy(() => import("../pages/learning/exams").then((module) => ({ default: module.ExamReportPage })));
const PlanPage = lazy(() => import("../pages/learning/plan").then((module) => ({ default: module.PlanPage })));
const StatsPage = lazy(() => import("../pages/learning/stats").then((module) => ({ default: module.StatsPage })));
const AIPage = lazy(() => import("../pages/learning/ai").then((module) => ({ default: module.AIPage })));

export const router = createBrowserRouter([
  {
    path: "/",
    element: <Navigate to="/login" replace />,
  },
  {
    element: <GuestOnly />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          { path: "/login", element: <LoginPage /> },
          { path: "/register", element: <RegisterPage /> },
          { path: "/forgot-password", element: <ForgotPasswordPage /> },
        ],
      },
    ],
  },
  {
    element: <AuthLayout />,
    children: [
      { path: "/admin/login", element: <LoginPage admin /> },
      { path: "/reset-password", element: <ResetPasswordPage /> },
      { path: "/verify-email", element: <VerifyEmailPage /> },
    ],
  },
  {
    path: "/admin",
    element: <AdminPage />,
  },
  {
    element: <RequireAuth />,
    children: [
      {
        path: "/app",
        element: <AppShell />,
        children: [
          { index: true, element: <HomePage /> },
          { path: "points", element: <PointsPage /> },
          { path: "library/:bookId?/:noteId?", element: <LibraryPage /> },
          { path: "fish", element: <FishPage /> },
          { path: "profile", element: <ProfilePage /> },
          { path: "subjects", element: <SubjectsPage /> },
          { path: "subjects/:subjectId", element: <SubjectDetailPage /> },
          { path: "questions", element: <QuestionsPage /> },
          { path: "questions/new", element: <QuestionEditorPage /> },
          { path: "questions/import", element: <QuestionImportPage /> },
          { path: "questions/:questionId/edit", element: <QuestionEditorPage /> },
          { path: "practice", element: <PracticePage /> },
          { path: "practice/guest", element: <GuestPractice /> },
          { path: "practice/session/:sessionId", element: <PracticeSessionPage /> },
          { path: "wrong-book", element: <WrongBookPage /> },
          { path: "exams", element: <ExamsPage /> },
          { path: "exams/new", element: <ExamBuilderPage /> },
          { path: "exams/sessions/:sessionId", element: <ExamSessionPage /> },
          { path: "exams/sessions/:sessionId/report", element: <ExamReportPage /> },
          { path: "plan", element: <PlanPage /> },
          { path: "stats", element: <StatsPage /> },
          { path: "ai", element: <AIPage /> },
          {
            path: "settings",
            element: <SettingsLayout />,
            children: [
              { index: true, element: <Navigate to="appearance" replace /> },
              { path: ":section", element: <SettingsSectionPage /> },
            ],
          },
          { path: ":moduleKey", element: <UpcomingPage /> },
        ],
      },
    ],
  },
  {
    path: "*",
    element: <NotFoundPage standalone />,
  },
]);
