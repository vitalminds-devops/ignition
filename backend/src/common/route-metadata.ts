import { Reflector } from '@nestjs/core';

export const Public = Reflector.createDecorator<undefined, boolean>({
  transform: () => true,
});
export const RawResponse = Reflector.createDecorator<undefined, boolean>({
  transform: () => true,
});
