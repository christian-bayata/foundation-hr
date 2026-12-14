import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, FlattenMaps } from 'mongoose';
import { UserType } from '../enum/user.enum';
import { Sex } from '../../../core_hr/employee/enum/employee.enum';
import {
  RefreshTokenEntry,
  ResetTokenData,
  TwoFactorSettings,
  VerificationTokenData,
} from '../interface/auth.interface';

export type UserDocument = User & Document;

@Schema({ timestamps: true })
export class User {
  @Prop({ type: String, required: true })
  firstName: string;

  @Prop({ type: String, required: true })
  lastName: string;

  @Prop({ type: String, required: true })
  email: string;

  @Prop({ type: String, required: true })
  password: string;

  @Prop({ type: Boolean, default: false })
  isEmailVerified: boolean;

  @Prop({ type: String, default: null })
  avatarUrl?: string | null;

  @Prop({ type: String, enum: Object.values(Sex), default: null })
  sex?: Sex | null;

  @Prop({ type: String, trim: true, default: null })
  phone?: string | null;

  @Prop({ type: String, trim: true, default: null })
  homeAddress?: string | null;

  @Prop({ type: String, enum: Object.values(UserType), default: UserType.COMPANY })
  userType: UserType;

  @Prop({
    type: {
      tokenHash: { type: String },
      expiresAt: { type: Date },
    },
    default: null,
  })
  emailVerificationToken?: VerificationTokenData | null;

  @Prop({
    type: {
      tokenHash: { type: String },
      expiresAt: { type: Date },
    },
    default: null,
  })
  resetToken?: ResetTokenData | null;

  @Prop({
    type: [
      {
        tokenHash: { type: String },
        expiresAt: { type: Date },
        createdAt: { type: Date },
        sessionId: { type: String },
        deviceName: { type: String, default: null },
        location: { type: String, default: null },
        lastActiveAt: { type: Date },
      },
    ],
    default: [],
  })
  refreshTokens: RefreshTokenEntry[];

  /** Shared login: written to the admin and the employee record together. */
  @Prop({ type: Date, default: null })
  passwordChangedAt?: Date | null;

  /** A display setting only; it changes nothing about how sign-in works. */
  @Prop({
    type: {
      enabled: { type: Boolean, default: false },
      enabledAt: { type: Date, default: null },
      phone: { type: String, default: null },
    },
    default: null,
    _id: false,
  })
  twoFactor?: TwoFactorSettings | null;

  /** Per account type; read through NotificationPreferenceService. */
  @Prop({ type: Object, default: undefined })
  notificationPreferences?: Record<string, any>;
}

export const UserSchema = SchemaFactory.createForClass(User);
UserSchema.index({ email: 1 }, { name: 'user_email_idx', unique: true });
