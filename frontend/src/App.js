import { useEffect } from 'react';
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
import SharedReportPage from './pages/SharedReportPage';
import AdmissionDashboard from './pages/AdmissionDashboard';
import SchoolChatbot from './components/Chatbot';
import { useSchoolBranding } from './services/schoolBranding';
import ThemeProvider from './components/ThemeProvider';
import AccountEntryLoader from './components/AccountEntryLoader';
import NotFound from './pages/NotFound';

const SchoolFavicon = () => {
  const { logoUrl } = useSchoolBranding();

  useEffect(() => {
    const favicon = document.querySelector('link[rel~="icon"]');
    if (!favicon) return undefined;

    const fallbackHref = favicon.dataset.defaultHref || favicon.href;
    favicon.dataset.defaultHref = fallbackHref;
    if (!logoUrl) {
      favicon.href = fallbackHref;
      favicon.removeAttribute('type');
      return undefined;
    }

    let active = true;
    const image = new Image();
    image.onload = () => {
      if (!active) return;
      try {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext('2d');
        if (!context || !image.naturalWidth || !image.naturalHeight) throw new Error('School logo could not be drawn.');

        const scale = Math.max(size / image.naturalWidth, size / image.naturalHeight);
        const width = image.naturalWidth * scale;
        const height = image.naturalHeight * scale;
        context.beginPath();
        context.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
        context.clip();
        context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
        favicon.href = canvas.toDataURL('image/png');
        favicon.type = 'image/png';
      } catch {
        favicon.href = logoUrl;
        favicon.removeAttribute('type');
      }
    };
    image.onerror = () => {
      if (!active) return;
      favicon.href = fallbackHref;
      favicon.removeAttribute('type');
    };
    image.src = logoUrl;

    return () => {
      active = false;
      image.onload = null;
      image.onerror = null;
    };
  }, [logoUrl]);

  return null;
};

function App() {
  return (
    <BrowserRouter>
      <SchoolFavicon />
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
          <Route path="/shared-report/:token" element={<SharedReportPage />} />
          <Route path="/admission" element={<AccountEntryLoader><AdmissionDashboard /></AccountEntryLoader>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        <SchoolChatbot />
      </ThemeProvider>
    </BrowserRouter>
  );
}

export default App;
