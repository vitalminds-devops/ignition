import { redirect } from 'next/navigation';
import { carWashesPath } from '@/features/car-washes/api';

export default function OfficeNewWashPage(): never {
  redirect(carWashesPath);
}
