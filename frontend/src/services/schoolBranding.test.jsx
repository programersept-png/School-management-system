import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import api from './api';
import { publishSchoolBranding, useSchoolBranding } from './schoolBranding';

jest.mock('./api', () => ({ get: jest.fn(), patch: jest.fn() }));

const BrandingView = () => {
  const branding = useSchoolBranding();
  return <div>{branding.schoolName}|{branding.logoUrl}</div>;
};

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
});

test('refreshes branding when the window regains focus', async () => {
  api.get.mockResolvedValueOnce({ data: { schoolName: 'First School', logoUrl: '' } });
  render(<BrandingView />);
  expect(await screen.findByText('First School|')).toBeInTheDocument();

  api.get.mockResolvedValueOnce({ data: { schoolName: 'Updated School', logoUrl: 'https://example.com/logo.png' } });
  fireEvent(window, new Event('focus'));

  expect(await screen.findByText('Updated School|https://example.com/logo.png')).toBeInTheDocument();
  await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
});

test('publishes logo changes immediately and notifies other tabs', async () => {
  api.get.mockResolvedValue({ data: { schoolName: 'First School', logoUrl: '' } });
  render(<BrandingView />);
  expect(await screen.findByText('First School|')).toBeInTheDocument();

  act(() => publishSchoolBranding({ schoolName: 'First School', logoUrl: 'https://example.com/new-logo.png' }));

  expect(screen.getByText('First School|https://example.com/new-logo.png')).toBeInTheDocument();
  expect(localStorage.getItem('school-branding-version')).toBeTruthy();

  api.get.mockResolvedValue({ data: { schoolName: 'First School', logoUrl: 'https://example.com/new-logo.png' } });
  fireEvent(window, new StorageEvent('storage', {
    key: 'school-branding-version',
    newValue: localStorage.getItem('school-branding-version')
  }));
  await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
});
