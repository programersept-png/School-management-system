import React, { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ProfilePictureEditor from './ProfilePictureEditor';
import api from '../services/api';

jest.mock('../services/api', () => ({
  patch: jest.fn()
}));

const pngDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6nK0AAAAASUVORK5CYII=';

beforeEach(() => {
  jest.clearAllMocks();
});

test('removes a profile picture and keeps the success confirmation visible', async () => {
  api.patch.mockResolvedValue({ data: { profilePic: '' } });
  const Harness = () => {
    const [value, setValue] = useState(pngDataUrl);
    return <ProfilePictureEditor value={value} name="Test Teacher" onSaved={setValue} />;
  };
  render(<Harness />);

  fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove picture' }));

  await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/auth/profile-picture', { profilePic: '' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Profile picture removed. Initials will be shown.');
  expect(screen.getByRole('button', { name: 'Remove picture' })).toBeDisabled();
});

test('shows an inline error when the profile picture cannot be saved', async () => {
  api.patch.mockRejectedValue({ response: { data: { message: 'Profile picture is too large.' } } });
  const Harness = () => {
    const [value, setValue] = useState(pngDataUrl);
    return <ProfilePictureEditor value={value} name="Test Teacher" onSaved={setValue} />;
  };
  render(<Harness />);

  fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove picture' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Profile picture is too large.');
  expect(screen.getByRole('button', { name: 'Remove picture' })).toBeEnabled();
});

test('rejects unsupported file types before preparing an upload', async () => {
  api.patch.mockResolvedValue({ data: { profilePic: '' } });
  render(<ProfilePictureEditor value="" name="Test Teacher" onSaved={jest.fn()} />);

  const file = new File(['not an image'], 'notes.txt', { type: 'text/plain' });
  fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [file] } });

  expect(await screen.findByRole('alert')).toHaveTextContent('Choose a PNG, JPEG, or WebP image.');
  expect(api.patch).not.toHaveBeenCalled();
});
