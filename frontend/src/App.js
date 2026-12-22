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
import AccountEntryLoader from './components/AccountEntryLoader';
import NotFound from './pages/NotFound';

function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <Routes>
          <Route path="/" element={<Login />} />
          <Route path="/teacher" element={<AccountEntryLoader><TeacherDashboard /></AccountEntryLoader>} />
          <Route path="/dean-studies" element={<AccountEntryLoader><DeanStudiesDashboard /></AccountEntryLoader>} />
          <Route path="/headmaster" element={<AccountEntryLoader><HeadmasterDashboard /></AccountEntryLoader>} />
          <Route path="/super-admin" element={<AccountEntryLoader><SuperAdminDashboard /></AccountEntryLoader>} />
          <Route path="/headmaster/teachers/new" element={<AccountEntryLoader><TeacherRegistration /></AccountEntryLoader>} />
          <Route path="/dean-discipline" element={<AccountEntryLoader><DeanDisciplineDashboard /></AccountEntryLoader>} />
          <Route path="/student" element={<AccountEntryLoader><StudentDashboard /></AccountEntryLoader>} />
          <Route path="/admission" element={<AccountEntryLoader><AdmissionDashboard /></AccountEntryLoader>} />
          <Route path="/student/assessments/:assessmentId" element={<AccountEntryLoader><StudentAssessmentAttempt /></AccountEntryLoader>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        <SchoolChatbot />
      </ThemeProvider>
    </BrowserRouter>
  );
}

export default App;
