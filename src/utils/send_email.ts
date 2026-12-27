import { Request, Response } from 'express';
import nodemailer from 'nodemailer';
import { prismaClient } from '../utils/database';
import { errorJson, generateOTP, successJson } from './common_funcs';
import { hash } from 'bcrypt';
import {
  emailPassword,
  ERROR_CODES,
  fromEmail,
  SALT,
  smtpPort,
  smtpServer,
  STATUS_CODES,
} from './consts';

export async function sendOTPOverEmail(
  req: Request,
  res: Response,
  email: string
): Promise<void> {
  try {
    const user = await prismaClient.user.findUnique({
      where: { email },
    });

    if (!user) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('User not found', ERROR_CODES.USER_NOT_FOUND));
      return;
    }

    const otp = generateOTP(4);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // expires in 10 minutes

    // We use Prisma’s upsert method so that if an OTP record already exists for the user
    // (using user_id as unique), it is updated; otherwise, a new record is created.
    await prismaClient.user.update({
      where: { id: user.id },
      data: { otp_code: otp },
    });

    const subject = 'OTP for password reset';
    const body = `Your OTP code is: ${otp}`;
    const emailSent = await sendEmail(
      subject,
      body,
      email,
      fromEmail,
      smtpServer,
      smtpPort,
      emailPassword
    );

    if (emailSent) {
      res
        .status(STATUS_CODES.UPDATE_SUCCESS)
        .json(successJson('OTP sent successfully!', null));
    } else {
      res
        .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
        .json(
          errorJson('Failed to send OTP email', ERROR_CODES.EMAIL_SEND_FAILED)
        );
    }
  } catch (error) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(
        errorJson(
          'Failed to generate or send OTP',
          ERROR_CODES.OTP_SEND_FAILED
        )
      );
  }
}

export async function sendEmail(
  subject: string,
  body: string,
  to: string,
  from: string,
  smtpServer: string,
  smtpPort: number,
  password: string | undefined
): Promise<boolean> {
  try {
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      host: smtpServer,
      port: smtpPort,
      secure: false, // true for port 465, false for other ports
      auth: {
        user: from,
        pass: password,
      },
    });
    // console.log("Email first: ", transporter.MailMessage);

    const info = await transporter.sendMail({
      from,
      to,
      subject,
      // TODO: fix if breaks
      // text: body,
      html: body,
    });
    // console.log("Email sent: ", info.response);
    return true;
  } catch (error) {
    // console.error("Error sending email:", error);
    return false;
  }
}

export async function verifyOTP(
  req: Request,
  res: Response,
  userEmail: string,
  otp: number
): Promise<void> {
  try {
    const otpDetails = await prismaClient.user.findUnique({
      where: { email: userEmail },
    });

    if (!otpDetails) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('User not found', ERROR_CODES.USER_NOT_FOUND));
      return;
    }

    if (!otpDetails.otp_code) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(
          errorJson(
            'No OTP found for this user. Please request a new OTP',
            ERROR_CODES.OTP_NOT_FOUND
          )
        );
      return;
    }

    if (parseInt(otpDetails.otp_code) !== otp) {
      res
        .status(STATUS_CODES.UNAUTHORIZED)
        .json(errorJson('Invalid OTP', ERROR_CODES.INVALID_OTP));
      return;
    }

    // if (new Date(otpDetails.expires_at) < new Date()) {
    //     res.status(400).json(errorJson("OTP expired", null));
    //     return;
    // }

    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(successJson('OTP verified successfully', null));
  } catch (error) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(errorJson('Failed to verify OTP', ERROR_CODES.OTP_VERIFY_FAILED));
  }
}
export async function resetPassword(
  req: Request,
  res: Response,
  email_address: string,
  password: string
): Promise<void> {
  try {
    if (!email_address || !password) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'email_address and password are required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }

    const userRecord = await prismaClient.user.findUnique({
      where: { email: email_address },
    });

    if (!userRecord) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('User not found', ERROR_CODES.USER_NOT_FOUND));
      return;
    }

    const newPassword = await hash(password, SALT);

    // Update the user's password
    await prismaClient.user.update({
      where: { id: userRecord.id },
      data: { password: newPassword },
    });

    res
      .status(STATUS_CODES.UPDATE_SUCCESS)
      .json(successJson('Password Reset Successfully!', null));
  } catch (error: any) {
    res
      .status(STATUS_CODES.UPDATE_FAILURE)
      .json(
        errorJson('Failed to reset password', ERROR_CODES.PASSWORD_RESET_FAILED)
      );
  }
}
