import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import api from '../services/api';
import PortalMessages from './PortalMessages';

jest.mock('../services/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn()
  }
}));

const teacherId = '507f1f77bcf86cd799439011';
const studentId = '507f1f77bcf86cd799439012';
const otherTeacherId = '507f1f77bcf86cd799439013';

const account = { id: teacherId, name: 'John Teacher', role: 'teacher', model: 'User' };
const recipients = [
  { id: otherTeacherId, name: 'Grace Otto', role: 'headmaster', model: 'User' },
  { id: studentId, name: 'Amina Namusoke', class: 'S1A', role: 'student', model: 'Student' }
];

const workspace = (overrides = {}) => ({
  account,
  recipients,
  messages: [],
  unreadCount: 0,
  permissions: { canBroadcast: false },
  ...overrides
});

const incoming = (overrides = {}) => ({
  _id: 'message-1',
  sender: studentId,
  senderModel: 'Student',
  receiver: teacherId,
  receiverModel: 'User',
  senderName: 'Amina Namusoke',
  receiverName: 'John Teacher',
  subject: 'Homework',
  body: 'Hello teacher',
  category: 'Academic',
  categoryConfidence: .9,
  isRead: false,
  direction: 'inbox',
  createdAt: '2026-11-27T08:00:00.000Z',
  ...overrides
});

beforeEach(() => {
  jest.clearAllMocks();
  api.patch.mockResolvedValue({ data: { updated: 1 } });
});

const openComposer = async () => {
  const buttons = await screen.findAllByRole('button', { name: 'New message' });
  userEvent.click(buttons[0]);
  await screen.findByLabelText('To');
};

test('groups messages by participant, searches conversations, and reports unread changes', async () => {
  const messages = [
    incoming(),
    incoming({
      _id: 'message-2',
      sender: teacherId,
      senderModel: 'User',
      receiver: studentId,
      receiverModel: 'Student',
      senderName: 'John Teacher',
      receiverName: 'Amina Namusoke',
      subject: 'Re: Homework',
      body: 'Please send your question.',
      isRead: true,
      direction: 'sent',
      createdAt: '2026-11-27T09:00:00.000Z'
    }),
    incoming({
      _id: 'message-3',
      sender: otherTeacherId,
      senderModel: 'User',
      senderName: 'Grace Otto',
      subject: 'Meeting',
      body: 'Staff meeting tomorrow',
      createdAt: '2026-11-27T10:00:00.000Z'
    })
  ];
  api.get.mockResolvedValueOnce({ data: workspace({ messages, unreadCount: 2 }) });
  const onWorkspaceChange = jest.fn();
  render(<PortalMessages onWorkspaceChange={onWorkspaceChange} />);

  const sidebar = screen.getByLabelText('Message conversations');
  await within(sidebar).findByText('Amina Namusoke');
  expect(within(sidebar).getAllByText('Amina Namusoke')).toHaveLength(1);
  expect(onWorkspaceChange).toHaveBeenCalledWith(expect.objectContaining({ unreadCount: 2 }));

  const search = screen.getByPlaceholderText('Search messages');
  userEvent.type(search, 'Grace');
  expect(within(sidebar).queryByText('Amina Namusoke')).not.toBeInTheDocument();
  expect(within(sidebar).getByText('Grace Otto')).toBeInTheDocument();
  userEvent.clear(search);

  userEvent.click(within(sidebar).getByText('Amina Namusoke'));
  await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/messages/read', { messageIds: ['message-1'] }));
  const chat = screen.getByLabelText('Selected conversation');
  expect(within(chat).getByText('Hello teacher')).toBeInTheDocument();
  expect(within(chat).getByText('Please send your question.')).toBeInTheDocument();
});

test('sends a reply within the selected conversation using its subject and participant', async () => {
  api.get.mockResolvedValueOnce({ data: workspace({ messages: [incoming()], unreadCount: 1 }) });
  api.post.mockResolvedValueOnce({
    data: incoming({
      _id: 'message-2',
      sender: teacherId,
      senderModel: 'User',
      receiver: studentId,
      receiverModel: 'Student',
      senderName: 'John Teacher',
      receiverName: 'Amina Namusoke',
      body: 'Thank you, Amina.',
      direction: 'sent',
      isRead: false,
      createdAt: '2026-11-27T11:00:00.000Z'
    })
  });
  render(<PortalMessages />);

  const sidebar = screen.getByLabelText('Message conversations');
  await within(sidebar).findByText('Amina Namusoke');
  userEvent.click(within(sidebar).getByText('Amina Namusoke'));
  await screen.findByLabelText('Message');
  userEvent.type(screen.getByLabelText('Message'), 'Thank you, Amina.');
  userEvent.click(screen.getByRole('button', { name: 'Send message' }));

  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/messages', {
    receiverId: studentId,
    receiverModel: 'Student',
    subject: 'Homework',
    body: 'Thank you, Amina.'
  }));
  expect(await screen.findByText('Thank you, Amina.')).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Message sent.');
});

test('validates every new-message field and focuses the first invalid field', async () => {
  api.get.mockResolvedValueOnce({ data: workspace() });
  const { container } = render(<PortalMessages />);
  await openComposer();

  fireEvent.submit(container.querySelector('form'));

  expect(screen.getByText('Choose a recipient.')).toBeInTheDocument();
  expect(screen.getByText('Enter a subject.')).toBeInTheDocument();
  expect(screen.getByText('Enter a message.')).toBeInTheDocument();
  expect(screen.getByLabelText('To')).toHaveFocus();
  expect(api.post).not.toHaveBeenCalled();
});

test('allows the headmaster to broadcast and shows the recipient count', async () => {
  api.get
    .mockResolvedValueOnce({ data: workspace({ account: { ...account, role: 'headmaster' }, permissions: { canBroadcast: true } }) })
    .mockResolvedValueOnce({ data: workspace({ account: { ...account, role: 'headmaster' }, permissions: { canBroadcast: true }, messages: [] }) });
  api.post.mockResolvedValueOnce({ data: { recipientCount: 2, receiverModel: 'All' } });
  render(<PortalMessages allowBroadcast />);

  await openComposer();
  userEvent.selectOptions(screen.getByLabelText('To'), 'All:__all__');
  userEvent.type(screen.getByLabelText('Subject'), 'School notice');
  userEvent.type(screen.getByLabelText('Message'), 'Please assemble in the hall.');
  userEvent.click(screen.getByRole('button', { name: 'Send message' }));

  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/messages', {
    receiverId: '__all__',
    receiverModel: 'All',
    subject: 'School notice',
    body: 'Please assemble in the hall.'
  }));
  expect(await screen.findByRole('status')).toHaveTextContent('Message sent to 2 school accounts.');
});

test('maps server field errors and preserves the draft for correction', async () => {
  api.get.mockResolvedValueOnce({ data: workspace() });
  api.post.mockRejectedValueOnce({
    response: {
      data: {
        message: 'Please correct the highlighted message fields.',
        fields: { body: 'Enter a shorter message.' }
      }
    }
  });
  render(<PortalMessages />);

  await openComposer();
  userEvent.selectOptions(screen.getByLabelText('To'), `Student:${studentId}`);
  userEvent.type(screen.getByLabelText('Subject'), 'Question');
  userEvent.type(screen.getByLabelText('Message'), 'My draft');
  userEvent.click(screen.getByRole('button', { name: 'Send message' }));

  expect(await screen.findByText('Enter a shorter message.')).toBeInTheDocument();
  expect(screen.getByLabelText('Message')).toHaveValue('My draft');
  expect(screen.getAllByRole('alert').some((alert) => alert.textContent.includes('Please correct the highlighted message fields.'))).toBe(true);
});

test('shows a load error and retries the workspace request', async () => {
  api.get
    .mockRejectedValueOnce({ response: { data: { message: 'Messages are temporarily unavailable.' } } })
    .mockResolvedValueOnce({ data: workspace({ messages: [incoming({ isRead: true })] }) });
  render(<PortalMessages />);

  expect(await screen.findByRole('alert')).toHaveTextContent('Messages are temporarily unavailable.');
  userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('Hello teacher')).toBeInTheDocument();
  expect(api.get).toHaveBeenCalledTimes(2);
});
