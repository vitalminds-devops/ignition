import { redirect } from 'next/navigation';

/** Adding a driver happens in the New driver Dialog on the list. */
export default function NewDriverRoute(): never {
  redirect('/drivers');
}
