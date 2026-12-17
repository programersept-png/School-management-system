import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Login from './pages/Login';
import TeacherDashboard from './pages/TeacherDashboard';
import DeanStudiesDashboard from './pages/DeanStudiesDashboard';
// Note: Create these components in the next steps, they are imported here for routing setup.
import HeadmasterDashboard from './pages/HeadmasterDashboard';
import SuperAdminDashboard from './pages/SuperAdminDashboard';
import TeacherRegistration from './pages/TeacherRegistration';
import DeanDisciplineDashboard from './pages/DeanDisciplineDashboard';
import StudentDashboard from './pages/StudentDashboard';
import AdmissionDashboard from './pages/AdmissionDashboard';
import StudentAssessmentAttempt from './components/online-assessments/StudentAssessmentAttempt';
import SchoolChatbot from './components/Chatbot';
import ThemeProvider from './components/ThemeProvider';

function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <Routes>
          <Route path="/" element={<Login />} />
          <Route path="/teacher" element={<TeacherDashboard />} />
          <Route path="/dean-studies" element={<DeanStudiesDashboard />} />
          <Route path="/headmaster" element={<HeadmasterDashboard />} />
          <Route path="/super-admin" element={<SuperAdminDashboard />} />
          <Route path="/headmaster/teachers/new" element={<TeacherRegistration />} />
          <Route path="/dean-discipline" element={<DeanDisciplineDashboard />} />
          <Route path="/student" element={<StudentDashboard />} />
          <Route path="/admission" element={<AdmissionDashboard />} />
          <Route path="/student/assessments/:assessmentId" element={<StudentAssessmentAttempt />} />
        </Routes>
        <SchoolChatbot />
      </ThemeProvider>
    </BrowserRouter>
  );
}

export default App;
