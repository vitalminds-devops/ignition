import { redirect } from 'next/navigation';

/** Adding a user happens in the Add user Dialog on the directory. */
export default function NewUserPage(): never {
  redirect('/admin/users');
}
