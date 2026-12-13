import { z } from "zod";

const optionalText = (max: number) => z.string().trim().max(max).optional();

export const leadStage = z.enum(["Lead mới", "Đã liên hệ", "Đang tư vấn", "Báo giá", "Đàm phán", "Thắng", "Thua"]);
export const activityType = z.enum(["call", "email", "meeting", "file", "note"]);

export const createLeadSchema = z.object({
  name: z.string().trim().min(1).max(160),
  company: z.string().trim().min(1).max(200),
  role: optionalText(160),
  email: z.union([z.string().trim().email().max(254), z.literal("")]).optional(),
  phone: optionalText(40),
  source: optionalText(80),
  sourceDetail: optionalText(240),
  stage: leadStage.optional(),
  score: z.number().int().min(0).max(100).optional(),
  owner: optionalText(160),
  ownerEmail: z.union([z.string().trim().email().max(254), z.literal("")]).optional(),
  industry: optionalText(120),
  need: optionalText(4000),
  budget: optionalText(160),
  timeline: optionalText(160),
  confidence: z.enum(["Thấp", "Trung bình", "Cao"]).optional(),
  verified: z.enum(["Đã xác minh", "Cần kiểm tra"]).optional(),
  nextAction: optionalText(240),
  nextAt: z.union([z.string().datetime(), z.literal("")]).optional(),
});

export const updateLeadSchema = createLeadSchema.partial().refine((value) => Object.keys(value).length > 0, {
  message: "At least one field must be provided.",
});

export const createTaskSchema = z.object({
  leadId: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(1).max(240),
  subtitle: optionalText(500),
  type: z.enum(["Gọi điện", "Email", "Cuộc họp", "Nhắc việc"]).optional(),
  due: z.string().datetime(),
  priority: z.enum(["Cao", "Vừa", "Thấp"]).optional(),
});

export const updateTaskSchema = z.object({
  done: z.boolean(),
});

export const createActivitySchema = z.object({
  type: activityType,
  title: z.string().trim().min(1).max(240),
  note: optionalText(4000),
  time: z.string().datetime().optional(),
});
