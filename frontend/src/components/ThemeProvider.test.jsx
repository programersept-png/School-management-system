import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ThemeProvider from './ThemeProvider';
import ThemeSwitcher from './ThemeSwitcher';
import api from '../services/api';

jest.mock('react-router-dom', () => ({
  useLocation: () => ({ pathname: '/teacher' })
}));

jest.mock('../services/api', () => ({
  patch: jest.fn()
}));

const renderThemeControls = () => render(
  <ThemeProvider>
    <ThemeSwitcher />
  </ThemeProvider>
);

beforeEach(() => {
  localStorage.clear();
  document.documentElement.dataset.theme = 'light';
  jest.clearAllMocks();
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: jest.fn(() => ({
      matches: false,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn()
    }))
  });
});

test('applies the theme saved on the user account', () => {
  localStorage.setItem('userInfo', JSON.stringify({
    token: 'test-token',
    themePreference: 'dark'
  }));

  renderThemeControls();

  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(screen.getByLabelText('Appearance')).toHaveValue('dark');
});

test('saves a selected theme to the account and local cache', async () => {
  localStorage.setItem('userInfo', JSON.stringify({
    token: 'test-token',
    themePreference: 'light'
  }));
  api.patch.mockResolvedValue({ data: { themePreference: 'dark' } });

  renderThemeControls();
  fireEvent.change(screen.getByLabelText('Appearance'), { target: { value: 'dark' } });

  await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/auth/preferences', {
    themePreference: 'dark'
  }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Saved'));
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(JSON.parse(localStorage.getItem('userInfo')).themePreference).toBe('dark');
  expect(localStorage.getItem('themePreference')).toBe('dark');
});

test('restores the previous theme when saving fails', async () => {
  localStorage.setItem('userInfo', JSON.stringify({
    token: 'test-token',
    themePreference: 'light'
  }));
  api.patch.mockRejectedValue(new Error('Network error'));

  renderThemeControls();
  fireEvent.change(screen.getByLabelText('Appearance'), { target: { value: 'dark' } });

  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Try again'));
  expect(document.documentElement.dataset.theme).toBe('light');
  expect(JSON.parse(localStorage.getItem('userInfo')).themePreference).toBe('light');
});
