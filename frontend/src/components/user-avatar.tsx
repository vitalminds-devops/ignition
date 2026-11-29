import { Avatar, AvatarFallback } from '@/components/ui/avatar';

/** A person's initials in a round shadcn Avatar; decorative next to their name. */
export function UserAvatar({
  firstName,
  lastName,
  size = 'default',
  className,
}: {
  firstName: string;
  lastName: string;
  size?: 'default' | 'sm' | 'lg';
  className?: string;
}) {
  const initials = (firstName.charAt(0) + lastName.charAt(0)).toUpperCase();
  return (
    <Avatar aria-hidden size={size} className={className}>
      <AvatarFallback>{initials}</AvatarFallback>
    </Avatar>
  );
}
