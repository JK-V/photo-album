import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { SectionPlaceholder } from '@/pages/SectionPlaceholder';
import { PhotosPage } from '@/pages/PhotosPage';
import { Archive, Copy, HardDrive, Heart, LibraryBig, Trash2 } from 'lucide-react';

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<PhotosPage />} />
        <Route
          path="favorites"
          element={
            <SectionPlaceholder
              title="Favorites"
              description="The moments you loved most, gathered in one place."
              icon={Heart}
              accent="Star any photo to pin it here"
            />
          }
        />
        <Route
          path="albums"
          element={
            <SectionPlaceholder
              title="Albums"
              description="Curated collections for trips, people, and projects."
              icon={LibraryBig}
              accent="Create albums from selected photos"
            />
          }
        />
        <Route
          path="archive"
          element={
            <SectionPlaceholder
              title="Archive"
              description="Tuck away photos you want to keep but not see in your timeline."
              icon={Archive}
              accent="Hidden from Photos, safe in your library"
            />
          }
        />
        <Route
          path="trash"
          element={
            <SectionPlaceholder
              title="Trash"
              description="Deleted photos rest here before being permanently removed."
              icon={Trash2}
              accent="Restore anything before you empty the trash"
            />
          }
        />
        <Route
          path="duplicates"
          element={
            <SectionPlaceholder
              title="Duplicates"
              description="Find exact copies and near-identical shots worth reclaiming."
              icon={Copy}
              accent="Review before anything moves to Trash"
            />
          }
        />
        <Route
          path="storage"
          element={
            <SectionPlaceholder
              title="Storage"
              description="Choose where originals live and let smart shift cut your storage bill."
              icon={HardDrive}
              accent="Local disk, S3, R2, B2 and more"
            />
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
