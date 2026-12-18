import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Login from './pages/Login';
import StudentDashboard from './pages/StudentDashboard';
import api from './services/api';

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate
}));

jest.mock('./services/api', () => ({
  post: jest.fn(),
  get: jest.fn(() => Promise.resolve({ data: {} }))
}));

jest.mock('./services/schoolBranding', () => ({
  useSchoolBranding: () => ({
    schoolName: 'Mubuga Technical Secondary School',
    logoUrl: ''
  })
}));

jest.mock('./components/Sidebar', () => () => <aside />);

const fillLoginForm = (email = 'teacher@example.com', password = 'secret123') => {
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
};

const fillRegistrationForm = () => {
  fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Test Student' } });
  fireEvent.change(screen.getByLabelText('Registration code'), { target: { value: 'MUB-ABCDE-23456' } });
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'student@example.com' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } });
  fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'password123' } });
};

beforeEach(() => {
  localStorage.clear();
  jest.clearAllMocks();
  api.get.mockResolvedValue({ data: {} });
});

test('validates required sign-in fields without asking for a role', () => {
  render(<Login />);

  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

  expect(screen.getByText('Enter your email address.')).toBeInTheDocument();
  expect(screen.getByText('Enter your password.')).toBeInTheDocument();
  expect(screen.queryByLabelText('Select your role')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Email address')).toHaveFocus();
  expect(api.post).not.toHaveBeenCalled();
});

test('does not autofocus the sign-in form on mobile screens', () => {
  const originalWidth = window.innerWidth;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 360 });

  try {
    render(<Login />);
    expect(screen.getByLabelText('Email address')).not.toHaveFocus();
  } finally {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  }
});

test('rejects an invalid email address', () => {
  render(<Login />);

  fillLoginForm('not-an-email');
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

  expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
});

test('signs in without a role and opens the returned dashboard', async () => {
  const user = {
    _id: 'user-1',
    name: 'Teacher',
    email: 'teacher@example.com',
    role: 'teacher',
    token: 'test-token'
  };
  api.post.mockResolvedValue({ data: user });
  render(<Login />);

  fillLoginForm(' teacher@example.com ');
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/teacher', { replace: true }));
  expect(api.post).toHaveBeenCalledWith('/auth/login', {
    email: 'teacher@example.com',
    password: 'secret123'
  });
  expect(JSON.parse(localStorage.getItem('userInfo'))).toEqual(user);
});

test('shows the sign-in API error and allows another attempt', async () => {
  api.post.mockRejectedValue({
    response: { data: { message: 'Invalid email or password' } }
  });
  render(<Login />);

  fillLoginForm();
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
});

test('toggles password visibility accessibly', () => {
  render(<Login />);
  const passwordInput = screen.getByLabelText('Password');
  const toggle = screen.getByRole('button', { name: 'Show password' });

  expect(passwordInput).toHaveAttribute('type', 'password');
  fireEvent.click(toggle);

  expect(passwordInput).toHaveAttribute('type', 'text');
  expect(toggle).toHaveAttribute('aria-label', 'Hide password');
  expect(toggle).toHaveAttribute('aria-pressed', 'true');
});

test('disables the form while a sign-in request is pending', async () => {
  let resolveLogin;
  api.post.mockReturnValue(new Promise((resolve) => {
    resolveLogin = resolve;
  }));
  render(<Login />);

  fillLoginForm();
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

  expect(screen.getByRole('button', { name: 'Signing in...' })).toBeDisabled();
  expect(screen.getByLabelText('Email address')).toBeDisabled();
  expect(screen.getByLabelText('Password')).toBeDisabled();
  expect(screen.getByRole('tab', { name: 'Create account' })).toBeDisabled();

  resolveLogin({
    data: { _id: 'user-1', name: 'Teacher', email: 'teacher@example.com', role: 'teacher', token: 'test-token' }
  });
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/teacher', { replace: true }));
});

test('opens account creation and validates every required field', () => {
  render(<Login />);

  fireEvent.click(screen.getByRole('tab', { name: 'Create account' }));
  expect(screen.getByRole('heading', { name: 'Create your account' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

  expect(screen.getByText('Enter your full name.')).toBeInTheDocument();
  expect(screen.getByText('Enter the registration code from your teacher.')).toBeInTheDocument();
  expect(screen.getByText('Enter your email address.')).toBeInTheDocument();
  expect(screen.getByText('Create a password.')).toBeInTheDocument();
  expect(screen.getByText('Confirm your password.')).toBeInTheDocument();
  expect(screen.queryByLabelText('Student ID')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Class')).not.toBeInTheDocument();
  expect(screen.getByText(/student ID is generated automatically/i)).toBeInTheDocument();
  expect(screen.getByLabelText('Full name')).toHaveFocus();
  expect(api.post).not.toHaveBeenCalled();
});

test('rejects mismatched registration passwords', () => {
  render(<Login />);
  fireEvent.click(screen.getByRole('tab', { name: 'Create account' }));
  fillRegistrationForm();
  fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'different123' } });

  fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

  expect(screen.getByText('Passwords do not match.')).toBeInTheDocument();
  expect(screen.getByLabelText('Confirm password')).toHaveFocus();
  expect(api.post).not.toHaveBeenCalled();
});

test('creates a student account and opens the student dashboard', async () => {
  const user = {
    _id: 'student-1',
    name: 'Test Student',
    email: 'student@example.com',
    role: 'student',
    token: 'test-token'
  };
  api.post.mockResolvedValue({ data: user });
  render(<Login />);
  fireEvent.click(screen.getByRole('tab', { name: 'Create account' }));
  fillRegistrationForm();

  fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/student', { replace: true }));
  expect(api.post).toHaveBeenCalledWith('/auth/register', {
    name: 'Test Student',
    registrationCode: 'MUB-ABCDE-23456',
    email: 'student@example.com',
    password: 'password123'
  });
  expect(JSON.parse(localStorage.getItem('userInfo'))).toEqual(user);
});

test('shows an inline error for an invalid teacher registration code', async () => {
  api.post.mockRejectedValue({
    response: {
      data: {
        message: 'This registration code is invalid or has expired. Ask your teacher for a new code.',
        fields: { registrationCode: 'Enter a valid, unexpired code from your teacher.' }
      }
    }
  });
  render(<Login />);
  fireEvent.click(screen.getByRole('tab', { name: 'Create account' }));
  fillRegistrationForm();

  fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('invalid or has expired');
  expect(screen.getByText('Enter a valid, unexpired code from your teacher.')).toBeInTheDocument();
  expect(screen.getByLabelText('Registration code')).toHaveFocus();
  expect(screen.getByLabelText('Registration code')).toHaveAttribute('aria-invalid', 'true');
});

test('shows a duplicate account error from registration', async () => {
  api.post.mockRejectedValue({
    response: { data: { message: 'An account with this email already exists.' } }
  });
  render(<Login />);
  fireEvent.click(screen.getByRole('tab', { name: 'Create account' }));
  fillRegistrationForm();

  fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('An account with this email already exists.');
  expect(screen.getByRole('button', { name: 'Create account' })).toBeEnabled();
});

test('redirects a non-student session to its own dashboard', () => {
  localStorage.setItem('userInfo', JSON.stringify({ token: 'teacher-token', role: 'teacher', name: 'Teacher' }));

  render(<StudentDashboard />);

  expect(mockNavigate).toHaveBeenCalledWith('/teacher', { replace: true });
  expect(api.get).not.toHaveBeenCalledWith('/student/dashboard');
});

test('leaves the student dashboard when another tab changes the shared session to a teacher', async () => {
  localStorage.setItem('userInfo', JSON.stringify({ token: 'student-token', role: 'student', name: 'Student' }));
  render(<StudentDashboard />);
  await waitFor(() => expect(api.get).toHaveBeenCalledWith('/student/dashboard'));

  localStorage.setItem('userInfo', JSON.stringify({ token: 'teacher-token', role: 'teacher', name: 'Teacher' }));
  fireEvent(window, new Event('storage'));

  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/teacher', { replace: true }));
});

test('rechecks the shared session when a student tab regains focus', async () => {
  localStorage.setItem('userInfo', JSON.stringify({ token: 'student-token', role: 'student', name: 'Student' }));
  render(<StudentDashboard />);
  await waitFor(() => expect(api.get).toHaveBeenCalledWith('/student/dashboard'));

  localStorage.setItem('userInfo', JSON.stringify({ token: 'teacher-token', role: 'teacher', name: 'Teacher' }));
  fireEvent(window, new Event('focus'));

  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/teacher', { replace: true }));
});
