import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuthStore } from '../stores/authStore.js';
import { useToast } from '../shared/ui/Toast.jsx';
import MyAdvisorCard from '../components/MyAdvisorCard.jsx';

export default function ProfilePage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { profile, updateProfile } = useAuthStore();

  const [name, setName] = useState(profile?.display_name || '');
  const [avatar, setAvatar] = useState(profile?.avatar_url || '');
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef(null);

  // US30: Advisor Office Hours & Availability
  const isAdvisor = profile?.role === 'Advisor';
  const [officeHours, setOfficeHours] = useState('');
  const [responseTimeNote, setResponseTimeNote] = useState('');
  const [savingAvailability, setSavingAvailability] = useState(false);

  useEffect(() => {
    setName(profile?.display_name || '');
    setAvatar(profile?.avatar_url || '');
  }, [profile?.display_name, profile?.avatar_url]);

  useEffect(() => {
    if (!isAdvisor) return undefined;
    let mounted = true;
    api
      .getMyPresence()
      .then((res) => {
        if (!mounted || !res) return;
        setOfficeHours(res.officeHours || '');
        setResponseTimeNote(res.responseTimeNote || '');
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [isAdvisor]);

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Please select an image file');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error('File size cannot exceed 5 MB');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 250;
        const MAX_HEIGHT = 250;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_WIDTH) {
            height *= MAX_WIDTH / width;
            width = MAX_WIDTH;
          }
        } else if (height > MAX_HEIGHT) {
          width *= MAX_HEIGHT / height;
          height = MAX_HEIGHT;
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.75);
        setAvatar(dataUrl);
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    setBusy(true);
    try {
      await updateProfile({ display_name: name, avatar_url: avatar });
      toast.success('Profile updated');
    } catch (e) {
      toast.error('Failed to save profile: ' + e.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAvailability = async (e) => {
    if (e) e.preventDefault();
    setSavingAvailability(true);
    try {
      const updated = await api.updateOfficeHours({
        office_hours: officeHours,
        response_time_note: responseTimeNote,
      });
      setOfficeHours(updated.officeHours || '');
      setResponseTimeNote(updated.responseTimeNote || '');
      toast.success('Office hours and availability saved');
    } catch (err) {
      toast.error('Failed to update availability: ' + err.message);
    } finally {
      setSavingAvailability(false);
    }
  };

  const initialLetter = String(name || profile?.username || 'A').trim().charAt(0).toUpperCase() || 'A';

  return (
    <div className="stack-v">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="t-page">My Profile</h1>
          <div className="t-meta" style={{ marginTop: 2 }}>
            Manage your display name, profile photo, and academic consultation details
          </div>
        </div>

        {isAdvisor && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate('/messages')}
          >
            Open Advisor Inbox <span className="cta-arrow">→</span>
          </button>
        )}
      </div>

      {/* Strict Vertical Full-Width Stack: 1. Account & Profile Settings -> 2. Advisor / Office Hours */}
      <section className="card">
        <div className="card-head">
          <h2 className="t-section">Account & Profile Settings</h2>
          <span className="pill pill-neutral">{profile?.role || 'Student'}</span>
        </div>

        <div
          className="card-body"
          style={{
            display: 'flex',
            gap: 24,
            alignItems: 'flex-start',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
            <div
              style={{
                width: 84,
                height: 84,
                borderRadius: '50%',
                background: 'var(--accent)',
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 28,
                fontWeight: 600,
                overflow: 'hidden',
                border: '1px solid var(--border)',
              }}
            >
              {avatar ? (
                <img
                  src={avatar}
                  alt="Avatar"
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                initialLetter
              )}
            </div>

            <input
              type="file"
              accept="image/*"
              ref={fileInputRef}
              onChange={handleFileChange}
              style={{ display: 'none' }}
            />

            <button
              type="button"
              className="btn btn-sm"
              style={{ width: '100%' }}
              onClick={() => fileInputRef.current?.click()}
            >
              Upload photo
            </button>
            {avatar && (
              <button
                type="button"
                className="btn btn-sm btn-danger"
                style={{ width: '100%' }}
                onClick={() => setAvatar('')}
              >
                Remove photo
              </button>
            )}
          </div>

          <div
            style={{
              flex: 1,
              minWidth: 240,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div>
              <label className="t-label">SDU Login</label>
              <input
                className="inp"
                style={{ width: '100%' }}
                value={profile?.username || ''}
                disabled
              />
            </div>

            <div>
              <label className="t-label">Role</label>
              <input
                className="inp"
                style={{ width: '100%' }}
                value={profile?.role || 'Student'}
                disabled
              />
            </div>

            <div>
              <label className="t-label">Display Name</label>
              <input
                className="inp"
                style={{ width: '100%' }}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter your display name"
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 4 }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={handleSave}
              >
                {busy ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom Full-Width Card: Advisor Office Hours (Advisor) OR My Academic Advisor (Student) */}
      {isAdvisor ? (
        <section className="card">
          <div className="card-head">
            <div>
              <h2 className="t-section">Advisor Office Hours & Availability</h2>
              <div className="t-meta" style={{ marginTop: 2 }}>
                Displayed to students in your assigned academic groups
              </div>
            </div>
            <span className="pill pill-ok">Visible to your assigned groups</span>
          </div>

          <form
            className="card-body"
            onSubmit={handleSaveAvailability}
            style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            <div>
              <label className="t-label">Office Hours</label>
              <input
                className="inp"
                style={{ width: '100%' }}
                value={officeHours}
                onChange={(e) => setOfficeHours(e.target.value)}
                maxLength={200}
                placeholder="e.g. Mon, Wed 14:00–16:00 (Room F-302)"
              />
            </div>

            <div>
              <label className="t-label">Typical Answer Time</label>
              <input
                className="inp"
                style={{ width: '100%' }}
                value={responseTimeNote}
                onChange={(e) => setResponseTimeNote(e.target.value)}
                maxLength={255}
                placeholder="e.g. Usually replies within 2 hours on weekdays"
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 4 }}>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={savingAvailability}
              >
                {savingAvailability ? 'Saving…' : 'Save Availability'}
              </button>
            </div>
          </form>
        </section>
      ) : (
        profile?.role !== 'Administrator' && <MyAdvisorCard />
      )}
    </div>
  );
}
