import { redirect } from 'next/navigation';

/** Recording fuel happens in the New fuel entry Dialog on the list. */
export default function NewFuelRoute(): never {
  redirect('/fuel');
}
