import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AdmissionDashboard from './AdmissionDashboard';
import api from '../services/api';

jest.mock('react-router-dom', () => {
  const navigate = jest.fn();
  return { useNavigate: () => navigate };
});

jest.mock('../services/api', () => ({
  get: jest.fn(),
  post: jest.fn(),
  patch: jest.fn()
}));

jest.mock('../components/Sidebar', () => function MockSidebar({ menuItems, onNavigate }) {
  return (
    <nav>
      {menuItems.map((item) => <button type="button" key={item.name} onClick={() => onNavigate(item.name)}>{item.name}</button>)}
    </nav>
  );
});

describe('AdmissionDashboard', () => {
  beforeEach(() => {
    localStorage.setItem('userInfo', JSON.stringify({
      token: 'test-token',
      role: 'admission_officer',
      name: 'Admission Officer'
    }));
    api.get.mockImplementation((path) => Promise.resolve({ data: path.endsWith('/classes') ? [] : [] }));
    api.post.mockReset();
    api.patch.mockReset();
  });

  it('registers a student and displays the generated admission number', async () => {
    const createdAdmission = {
      _id: 'admission-1',
      admissionNumber: 'ADM2026001',
      name: 'Alex Mugenzi',
      dateOfBirth: '2010-05-04T00:00:00.000Z',
      gender: 'Male',
      address: 'Mubuga',
      parentGuardianName: 'Sam Mugenzi',
      parentGuardianPhone: '0781234567',
      parentGuardianEmail: '',
      academicYear: '2026',
      admissionStatus: 'Pending',
      documents: []
    };
    api.post.mockResolvedValue({ data: createdAdmission });
    render(<AdmissionDashboard />);

    fireEvent.click(await screen.findByRole('button', { name: 'Register Student' }));
    fireEvent.change(await screen.findByLabelText('Student full name'), { target: { value: 'Alex Mugenzi' } });
    fireEvent.change(screen.getByLabelText('Date of birth'), { target: { value: '2010-05-04' } });
    fireEvent.change(screen.getByLabelText('Gender'), { target: { value: 'Male' } });
    fireEvent.change(screen.getByLabelText('Parent / guardian name'), { target: { value: 'Sam Mugenzi' } });
    fireEvent.change(screen.getByLabelText('Parent / guardian phone'), { target: { value: '0781234567' } });
    fireEvent.change(screen.getByLabelText('Home address'), { target: { value: 'Mubuga' } });
    fireEvent.click(screen.getByRole('button', { name: 'Register student' }));

    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/admission/records', expect.objectContaining({
      name: 'Alex Mugenzi',
      parentGuardianPhone: '0781234567',
      gender: 'Male'
    })));
    expect(await screen.findByText('ADM2026001')).toBeInTheDocument();
    expect(screen.getByText('Alex Mugenzi')).toBeInTheDocument();
  });

  it('shows current student accounts with searchable class and contact details', async () => {
    api.get.mockImplementation((path) => {
      if (path === '/admission/students') {
        return Promise.resolve({
          data: [{
            _id: 'student-1',
            studentId: 'STU2026001',
            name: 'Alex Mugenzi',
            email: 'alex@example.com',
            class: 'S2',
            stream: 'Science',
            registeredAt: '2026-01-10T00:00:00.000Z'
          }]
        });
      }
      return Promise.resolve({ data: path.endsWith('/classes') ? [] : [] });
    });
    render(<AdmissionDashboard />);

    fireEvent.click(await screen.findByRole('button', { name: 'Current Students' }));

    expect(await screen.findByText('STU2026001')).toBeInTheDocument();
    expect(screen.getByText('alex@example.com')).toBeInTheDocument();
    expect(screen.getByText('Science')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Search current students'), { target: { value: 'S2' } });
    expect(screen.getByText('Alex Mugenzi')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('/admission/students');
  });
});
