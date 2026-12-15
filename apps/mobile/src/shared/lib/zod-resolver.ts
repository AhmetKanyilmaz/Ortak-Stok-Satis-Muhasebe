import { type FieldErrors, type FieldValues, type Resolver } from 'react-hook-form';
import { type z } from 'zod';

/**
 * Lightweight, dependency-free Zod v4 resolver for React Hook Form.
 */
export function createZodResolver<TValues extends FieldValues>(
  schema: z.ZodType<TValues>,
): Resolver<TValues> {
  return async (values) => {
    const parsed = schema.safeParse(values);
    if (parsed.success) {
      return {
        values: parsed.data,
        errors: {},
      };
    }

    const fieldErrors: Record<string, { type: string; message: string }> = {};
    for (const issue of parsed.error.issues) {
      const pathKey = issue.path.map(String).join('.');
      if (pathKey && !fieldErrors[pathKey]) {
        fieldErrors[pathKey] = {
          type: issue.code,
          message: issue.message,
        };
      }
    }

    return {
      values: {},
      errors: fieldErrors as FieldErrors<TValues>,
    };
  };
}
