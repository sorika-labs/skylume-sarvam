import { z } from "zod";

export const apricityProtocolTraceSchema = z
  .object({
    traceId: z.string().min(1).optional(),
    parentId: z.string().min(1).optional(),
    spanId: z.string().min(1).optional(),
    traceparent: z.string().min(1).optional(),
  })
  .strict();
export type ApricityProtocolTrace = z.infer<typeof apricityProtocolTraceSchema>;
