import { Request, Response } from 'express';
import { errorJson, successJson } from '../utils/common_funcs';
import {
  ERROR_CODES,
  PROFESSOR_ROLE,
  STATUS_CODES,
  STUDENT_ROLE,
} from '../utils/consts';
import { prismaClient } from '../utils/database';
import { TestRequestBody, TestStatus } from '../models/test_req_body';
import { Question } from '../models/testQuestion_req_body';
import { TestSubmissionReqBody } from '../models/test_submission_req_body';
import { AuthenticatedRequest } from '../middlewares/authMiddleware';
import redisClient from '../utils/redisClient';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';

async function ensureProfessorOwnsTest(
  req: AuthenticatedRequest,
  res: Response,
  testId: string
): Promise<boolean> {
  if (req.user?.role_name !== PROFESSOR_ROLE) return true;

  const test = await prismaClient.test.findUnique({
    where: { id: testId },
    select: { user_id: true },
  });
  if (!test) {
    res
      .status(STATUS_CODES.SELECT_FAILURE)
      .json(errorJson('Test not found', ERROR_CODES.TEST_NOT_FOUND));
    return false;
  }
  if (test.user_id !== req.user.user_id) {
    res
      .status(STATUS_CODES.FORBIDDEN_REQUEST)
      .json(errorJson('Forbidden: test does not belong to you', ERROR_CODES.FORBIDDEN));
    return false;
  }
  return true;
}

async function ensureProfessorOwnsQuestion(
  req: AuthenticatedRequest,
  res: Response,
  questionId: string
): Promise<boolean> {
  if (req.user?.role_name !== PROFESSOR_ROLE) return true;

  const question = await prismaClient.testQuestion.findUnique({
    where: { id: questionId },
    select: { test_id: true },
  });
  if (!question) {
    res
      .status(STATUS_CODES.SELECT_FAILURE)
      .json(errorJson('Question not found', ERROR_CODES.QUESTION_NOT_FOUND));
    return false;
  }
  return ensureProfessorOwnsTest(req, res, question.test_id);
}

// ====== Tests ======
export const getTests = async (
  req: AuthenticatedRequest,
  res: Response,
  professor_id: string
): Promise<void> => {
  try {
    if (!professor_id) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'professor_id query parameter is required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }
    if (
      req.user?.role_name === PROFESSOR_ROLE &&
      professor_id !== req.user.user_id
    ) {
      res
        .status(STATUS_CODES.FORBIDDEN_REQUEST)
        .json(
          errorJson(
            "Forbidden: you are not allowed to access another professor's tests",
            ERROR_CODES.FORBIDDEN
          )
        );
      return;
    }

    const tests = await prismaClient.test.findMany({
      where: { user_id: professor_id },
    });

    if (tests.length === 0) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(
          errorJson(
            'No tests found for the given professor_id',
            ERROR_CODES.TEST_NOT_FOUND
          )
        );
      return;
    }

    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(successJson('Test fetched Succesfully!', tests));
  } catch (error) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(errorJson('Failed to fetch tests', ERROR_CODES.TEST_FETCH_FAILED));
  }
};

export const getTestStatus = async (
  req: AuthenticatedRequest,
  res: Response,
  test_id: string
): Promise<void> => {
  if (!test_id) {
    res
      .status(STATUS_CODES.BAD_REQUEST)
      .json(
        errorJson('test_id is required', ERROR_CODES.MISSING_REQUIRED_FIELDS)
      );
    return;
  }

  try {
    if (!(await ensureProfessorOwnsTest(req, res, test_id))) return;
    if (redisClient.isReady) {
      const testStatus = await redisClient.get(test_id);
      // const keys = await redisClient.keys("*");
      // const values = await redisClient.mGet(keys);
      // const keyValuePairs = keys.map((key, index) => ({
      //   key,
      //   value: values[index]
      // }));
      // console.log("Redis Data:", keyValuePairs);
      if (testStatus) {
        res
          .status(STATUS_CODES.SELECT_SUCCESS)
          .json(successJson('Test Status fetched successfully!', testStatus));
        return;
      }
    } else {
      // logger.log("redis operations failed");
    }
  } catch (redisError) {
    // logger.log("redis client error");
  }

  try {
    const test = await prismaClient.test.findUnique({
      where: { id: test_id },
      select: { test_status: true, test_timestamp: true, total_time: true },
    });
    if (!test) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('Test not found', ERROR_CODES.TEST_NOT_FOUND));
      return;
    }

    const testStartTime = test.test_timestamp
      ? new Date(test.test_timestamp).getTime()
      : Date.now();

    if (testStartTime + test.total_time * 60 * 1000 < Date.now()) {
      await prismaClient.test.update({
        where: { id: test_id },
        data: { test_status: TestStatus.Completed },
      });
      // NOTE: I have set the expiry time of the completed to 5 min for some req after test is Ended
      await redisClient.set(test_id, TestStatus.Completed, { EX: 5 * 60 });
      res
        .status(STATUS_CODES.SELECT_SUCCESS)
        .json(
          successJson('Test Status fetched Succesfully!', TestStatus.Completed)
        );
      return;
    }
    // console.log("Data from db:", test);

    try {
      if (redisClient.isReady)
        await redisClient.set(test_id, test.test_status, {
          EX: (test.total_time || 30) * 60,
        }); // expiriy expects in seconds
    } catch (redisErr) {}

    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(successJson('Test Status fetched Succesfully!', test.test_status));
  } catch (error) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(
        errorJson('Failed to fetch test status', ERROR_CODES.TEST_FETCH_FAILED)
      );
  }
};

// Get test using subject_id
export const getSubjectTests = async (
  req: AuthenticatedRequest,
  res: Response,
  subject_id: string,
  user_id: string
): Promise<void> => {
  try {
    if (!subject_id || (!user_id && req.user?.role_name !== STUDENT_ROLE)) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'subject_id and user_id query parameters are required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }
    if (req.user?.role_name === STUDENT_ROLE) {
      user_id = req.user.user_id;
    }

    const tests = await prismaClient.test.findMany({
      where: {
        subject_id: subject_id,
        test_status: { not: TestStatus.Scheduled },
      },
      select: {
        id: true,
        title: true,
        test_status: true,
        test_timestamp: true,
        total_time: true,
        testSubmissions: {
          where: { user_id: user_id },
          select: { score: true, is_submitted: true },
        },
      },
    });

    if (tests.length == 0) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(
          errorJson(
            'No tests found for the given subject_id',
            ERROR_CODES.TEST_NOT_FOUND
          )
        );
      return;
    }

    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(successJson('Test fetched Succesfully!', tests));
  } catch (error) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(
        errorJson(
          'Failed to fetch subject tests',
          ERROR_CODES.TEST_FETCH_FAILED
        )
      );
  }
};

export const createTest = async (
  req: Request,
  res: Response,
  professorId: string
): Promise<void> => {
  try {
    const { title, start_time, subject_id, test_duration }: TestRequestBody =
      req.body;
    if (!title || !subject_id) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'title and subject_id are required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }

    const startTime = start_time ? new Date(start_time) : new Date();

    if (start_time && isNaN(startTime.getTime())) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'Invalid start_time format',
            ERROR_CODES.TEST_INVALID_START_TIME
          )
        );
      return;
    }
    if (start_time && startTime.getTime() < Date.now()) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'start_time cannot be in the past',
            ERROR_CODES.TEST_START_TIME_PAST
          )
        );
      return;
    }

    const test = await prismaClient.test.create({
      data: {
        user_id: professorId,
        subject_id: subject_id,
        title: title,
        test_timestamp: startTime,
        total_time: test_duration ?? undefined,
      },
    });

    res
      .status(STATUS_CODES.CREATE_SUCCESS)
      .json(successJson('Test created Succesfully', test.id));
  } catch (error) {
    res
      .status(STATUS_CODES.CREATE_FAILURE)
      .json(errorJson('Failed to create test', ERROR_CODES.TEST_CREATE_FAILED));
  }
};

export const updateTest = async (
  req: AuthenticatedRequest,
  res: Response,
  testId: string
): Promise<void> => {
  try {
    if (!testId) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson('test_id is required', ERROR_CODES.MISSING_REQUIRED_FIELDS)
        );
      return;
    }
    if (!(await ensureProfessorOwnsTest(req, res, testId))) return;
    const reqBody: TestRequestBody = req.body;
    if (
      reqBody.test_status &&
      !Object.values(TestStatus).includes(reqBody.test_status)
    ) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            `Invalid test_status. Must be one of: ${Object.values(TestStatus).join(', ')}`,
            ERROR_CODES.TEST_INVALID_STATUS
          )
        );
      return;
    }
    const start_time = reqBody.start_time;
    const startTime = start_time ? new Date(start_time) : new Date();

    if (start_time && isNaN(startTime.getTime())) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'Invalid start_time format',
            ERROR_CODES.TEST_INVALID_START_TIME
          )
        );
      return;
    }
    if (start_time && startTime.getTime() < Date.now()) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'start_time cannot be in the past',
            ERROR_CODES.TEST_START_TIME_PAST
          )
        );
      return;
    }

    await prismaClient.test.update({
      where: { id: testId },
      data: {
        title: reqBody.title ?? undefined,
        subject_id: reqBody.subject_id ?? undefined,
        test_timestamp: reqBody.start_time ? startTime : undefined,
        total_time: reqBody.test_duration ?? undefined,
        test_status: reqBody.test_status ?? undefined,
      },
    });

    res
      .status(STATUS_CODES.UPDATE_SUCCESS)
      .json(successJson('Test Updated Succesfully!', 1));
  } catch (error) {
    if (
      error instanceof PrismaClientKnownRequestError &&
      error.code === 'P2025'
    ) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('Test not found', ERROR_CODES.TEST_NOT_FOUND));
      return;
    }
    res
      .status(STATUS_CODES.UPDATE_FAILURE)
      .json(errorJson('Failed to update test', ERROR_CODES.TEST_UPDATE_FAILED));
  }
};

export const startTest = async (
  req: AuthenticatedRequest,
  res: Response,
  testId: string
): Promise<void> => {
  try {
    if (!testId) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson('test_id is required', ERROR_CODES.MISSING_REQUIRED_FIELDS)
        );
      return;
    }
    if (!(await ensureProfessorOwnsTest(req, res, testId))) return;

    const test = await prismaClient.test.update({
      where: { id: testId },
      data: {
        test_status: TestStatus.InProgress,
        test_timestamp: new Date(),
      },
      select: { id: true, test_status: true, total_time: true },
    });

    try {
      //  NOTE: Redis Notes
      // To check if the the client is connected and ready to send commands, use client.isReady which returns a boolean.client.isOpen is also available.
      // This returns true when the client’s underlying socket is open, and false when it isn’t(for example when the client is still
      // connecting or reconnecting after a network error).
      if (redisClient.isReady) {
        await redisClient.set(test.id, test.test_status, {
          EX: (test.total_time || 30) * 60,
        }); // expiriy expects in seconds
      } else {
        // logger.log("redis operations failed");
      }
    } catch (redisErr) {
      // logger.log("redis operations failed");
    }

    res
      .status(STATUS_CODES.UPDATE_SUCCESS)
      .json(successJson('Test Started Succesfully!', 1));
  } catch (error) {
    if (
      error instanceof PrismaClientKnownRequestError &&
      error.code === 'P2025'
    ) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('Test not found', ERROR_CODES.TEST_NOT_FOUND));
      return;
    }
    res
      .status(STATUS_CODES.UPDATE_FAILURE)
      .json(errorJson('Failed to start test', ERROR_CODES.TEST_UPDATE_FAILED));
  }
};

export const endTest = async (
  req: AuthenticatedRequest,
  res: Response,
  testId: string
): Promise<void> => {
  try {
    if (!testId) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson('test_id is required', ERROR_CODES.MISSING_REQUIRED_FIELDS)
        );
      return;
    }
    if (!(await ensureProfessorOwnsTest(req, res, testId))) return;
    await prismaClient.test.update({
      where: { id: testId },
      data: { test_status: TestStatus.Completed },
    });

    res
      .status(STATUS_CODES.UPDATE_SUCCESS)
      .json(successJson('Test Ended Succesfully!', 1));
  } catch (error) {
    if (
      error instanceof PrismaClientKnownRequestError &&
      error.code === 'P2025'
    ) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('Test not found', ERROR_CODES.TEST_NOT_FOUND));
      return;
    }
    res
      .status(STATUS_CODES.UPDATE_FAILURE)
      .json(errorJson('Failed to end test', ERROR_CODES.TEST_UPDATE_FAILED));
  }
};

export const deleteTest = async (
  req: AuthenticatedRequest,
  res: Response,
  testId: string
): Promise<void> => {
  try {
    if (!testId) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson('test_id is required', ERROR_CODES.MISSING_REQUIRED_FIELDS)
        );
      return;
    }
    if (!(await ensureProfessorOwnsTest(req, res, testId))) return;
    await prismaClient.test.delete({ where: { id: testId } });

    res
      .status(STATUS_CODES.DELETE_SUCCESS)
      .json(successJson('Test Deleted Succesfully!', 1));
  } catch (error) {
    if (
      error instanceof PrismaClientKnownRequestError &&
      error.code === 'P2025'
    ) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('Test not found', ERROR_CODES.TEST_NOT_FOUND));
      return;
    }
    res
      .status(STATUS_CODES.DELETE_FAILURE)
      .json(errorJson('Failed to delete test', ERROR_CODES.TEST_DELETE_FAILED));
  }
};

// ====== Questions ======
export const getQuestions = async (
  req: AuthenticatedRequest,
  res: Response,
  testId: string
): Promise<void> => {
  try {
    if (!testId) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson('test_id is required', ERROR_CODES.MISSING_REQUIRED_FIELDS)
        );
      return;
    }
    if (!(await ensureProfessorOwnsTest(req, res, testId))) return;

    let questionOptions = await prismaClient.testQuestion.findMany({
      where: { test_id: testId },
      select: {
        id: true,
        question_text: true,
        marks: true,
        options: {
          select: {
            id: true,
            option_text: true,
          },
        },
        _count: { select: { options: { where: { is_correct: true } } } },
      },
    });
    if (!questionOptions || questionOptions.length === 0) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(
          errorJson(
            'No questions found for the given test_id',
            ERROR_CODES.QUESTION_NOT_FOUND
          )
        );
      return;
    }
    // console.log(questionOptions, testId);
    const payload = questionOptions.map((q) => {
      // console.log(q);
      const multiple_choice = (q._count?.options ?? 0) > 1;
      // remove _count from returned object
      // using destructuring to avoid mutating original q
      const { _count, ...rest } = q;
      return { ...rest, multiple_choice };
    });

    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(successJson('Quesion and Options fetched Succesfully!', payload));
  } catch (error) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(
        errorJson(
          'Failed to fetch test questions',
          ERROR_CODES.QUESTION_FETCH_FAILED
        )
      );
  }
};

export const createQuestion = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const reqBody: Question = req.body;
    if (
      !reqBody ||
      typeof reqBody !== 'object' ||
      typeof reqBody.test_id !== 'string' ||
      !reqBody.test_id ||
      typeof reqBody.question_text !== 'string' ||
      !Array.isArray(reqBody.options)
    ) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'test_id, question_text, and options array are required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }
    if (
      !reqBody.options.every(
        (option) =>
          option &&
          typeof option.option_text === 'string' &&
          typeof option.is_correct === 'boolean'
      )
    ) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'options must contain option_text and boolean is_correct',
            ERROR_CODES.INVALID_INPUT
          )
        );
      return;
    }
    if (!(await ensureProfessorOwnsTest(req, res, reqBody.test_id))) return;
    const marks = parseInt(reqBody.question_marks);
    if (isNaN(marks)) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'question_marks must be a valid number',
            ERROR_CODES.INVALID_INPUT
          )
        );
      return;
    }

    // A good practice to code will be to keep both the creation of Question and the QuesionOptions in a transaction
    // But as we dont know about the transaction policy in Superbase I have not Implemented it
    // prismaClient.$transaction(async (t) => {
    //   write both the below funcions here
    // });
    const question = await prismaClient.testQuestion.create({
      data: {
        test_id: reqBody.test_id,
        question_text: reqBody.question_text,
        marks: marks,
        options: {
          createMany: {
            data: reqBody.options.map((option) => ({
              option_text: option.option_text,
              is_correct: option.is_correct,
            })),
          },
        },
      },
      select: { id: true },
    });

    res
      .status(STATUS_CODES.CREATE_SUCCESS)
      .json(
        successJson(
          'Question and Its Options Created Succesfully!',
          question.id
        )
      );
  } catch (error) {
    res
      .status(STATUS_CODES.CREATE_FAILURE)
      .json(
        errorJson(
          'Failed to create question',
          ERROR_CODES.QUESTION_CREATE_FAILED
        )
      );
  }
};

export const updateQuestion = async (
  req: AuthenticatedRequest,
  res: Response,
  questionId: string
): Promise<void> => {
  if (!questionId) {
    res
      .status(STATUS_CODES.BAD_REQUEST)
      .json(
        errorJson(
          'question_id is required',
          ERROR_CODES.MISSING_REQUIRED_FIELDS
        )
      );
    return;
  }
  try {
    if (!(await ensureProfessorOwnsQuestion(req, res, questionId))) return;
    const reqBody: Question = req.body;
    if (
      !reqBody ||
      typeof reqBody !== 'object' ||
      (reqBody.options !== undefined &&
        (!Array.isArray(reqBody.options) ||
          !reqBody.options.every(
            (option) =>
              option &&
              typeof option.option_text === 'string' &&
              typeof option.is_correct === 'boolean'
          )))
    ) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'options must be an array of valid option objects',
            ERROR_CODES.INVALID_INPUT
          )
        );
      return;
    }

    let marks: number | undefined = undefined;
    if (reqBody.question_marks) {
      marks = parseInt(reqBody.question_marks);
      if (isNaN(marks)) {
        res
          .status(STATUS_CODES.BAD_REQUEST)
          .json(
            errorJson(
              'question_marks must be a valid number',
              ERROR_CODES.INVALID_INPUT
            )
          );
        return;
      }
    }

    if (!reqBody.options || reqBody.options.length === 0) {
      await prismaClient.testQuestion.update({
        where: { id: questionId },
        data: {
          question_text: reqBody.question_text ?? undefined,
          marks,
        },
      });
    } else {
      await prismaClient.testQuestion.update({
        where: { id: questionId },
        data: {
          question_text: reqBody.question_text ?? undefined,
          marks: marks,
          options: {
            deleteMany: {}, // first delete all the options before so as to avoid repetition
            createMany: {
              data: reqBody.options.map((option) => ({
                option_text: option.option_text,
                is_correct: option.is_correct,
              })),
            },
          },
        },
      });
    }

    res
      .status(STATUS_CODES.UPDATE_SUCCESS)
      .json(successJson('Question updated successfully!', 1));
  } catch (error) {
    if (
      error instanceof PrismaClientKnownRequestError &&
      error.code === 'P2025'
    ) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('Question not found', ERROR_CODES.QUESTION_NOT_FOUND));
      return;
    }
    res
      .status(STATUS_CODES.UPDATE_FAILURE)
      .json(
        errorJson(
          'Failed to update question',
          ERROR_CODES.QUESTION_UPDATE_FAILED
        )
      );
  }
};

export const deleteQuestion = async (
  req: AuthenticatedRequest,
  res: Response,
  questionId: string
): Promise<void> => {
  if (!questionId) {
    res
      .status(STATUS_CODES.BAD_REQUEST)
      .json(
        errorJson(
          'question_id is required',
          ERROR_CODES.MISSING_REQUIRED_FIELDS
        )
      );
    return;
  }
  try {
    if (!(await ensureProfessorOwnsQuestion(req, res, questionId))) return;
    // questionOptions will be deleted via onDetele:Cascade
    await prismaClient.testQuestion.delete({ where: { id: questionId } });

    res
      .status(STATUS_CODES.DELETE_SUCCESS)
      .json(
        successJson('Question and Related options deleted Succesfully!', null)
      );
  } catch (error) {
    if (
      error instanceof PrismaClientKnownRequestError &&
      error.code === 'P2025'
    ) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('Question not found', ERROR_CODES.QUESTION_NOT_FOUND));
      return;
    }
    res
      .status(STATUS_CODES.DELETE_FAILURE)
      .json(
        errorJson(
          'Failed to delete question',
          ERROR_CODES.QUESTION_DELETE_FAILED
        )
      );
  }
};

// ====== Submissions ======
export const getSubmissions = async (
  req: AuthenticatedRequest,
  res: Response,
  testId: string
): Promise<void> => {
  try {
    if (!testId) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'test_id is required in URL params',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }
    if (!(await ensureProfessorOwnsTest(req, res, testId))) return;

    const testSubmissions = await prismaClient.testSubmission.findMany({
      where: { test_id: testId },
      select: {
        id: true,
        user_id: true,
        score: true,
        user: {
          select: { full_name: true },
        },
      },
    });

    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(successJson('Test Submission Found Succesfully!', testSubmissions));
  } catch (error) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(
        errorJson(
          'Failed to fetch test submissions',
          ERROR_CODES.SUBMISSION_FETCH_FAILED
        )
      );
  }
};

export const saveStudentSubmissions = async (
  req: AuthenticatedRequest,
  res: Response,
  testSubmissionReqBody: TestSubmissionReqBody
): Promise<void> => {
  try {
    const { test_id, user_id, answer } = testSubmissionReqBody;
    if (!test_id || !user_id || !Array.isArray(answer)) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'test_id, user_id, and answer array are required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }
    if (
      req.user?.role_name === STUDENT_ROLE &&
      req.user.user_id !== user_id
    ) {
      res
        .status(STATUS_CODES.FORBIDDEN_REQUEST)
        .json(
          errorJson(
            'Forbidden: Students can only save their own submissions',
            ERROR_CODES.FORBIDDEN
          )
        );
      return;
    }
    // take test_id, user_id from frontend
    // if they not have then they send test_id and user_id
    // i have to save the submission if
    //    - if test_status !== TestStatus.InProgress
    //    - test_timestamp + total_time > Date.now()
    // else  send the respective response

    let test = await prismaClient.test.findUnique({
      where: { id: test_id },
      select: {
        test_status: true,
        test_timestamp: true,
        total_time: true,
        testSubmissions: {
          where: { user_id },
          select: { id: true, is_submitted: true },
        },
      },
    });

    if (!test) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(
          errorJson(
            'Test not found for the given test_id',
            ERROR_CODES.TEST_NOT_FOUND
          )
        );
      return;
    }
    // WARN: below condition should never occur logically
    if (!test.test_timestamp) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'Test start timestamp is missing',
            ERROR_CODES.TEST_TIMESTAMP_MISSING
          )
        );
      return;
    }
    const now = Date.now();
    const startTime = test.test_timestamp.getTime();
    const endTime = startTime + test.total_time * 60 * 1000;
    if (startTime > now) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson('Test has not started yet', ERROR_CODES.TEST_NOT_STARTED)
        );
      return;
    }
    if (endTime < now) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson('Test has ended; time is over', ERROR_CODES.TEST_TIME_OVER)
        );
      return;
    }
    if (test.test_status !== TestStatus.InProgress) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson('Test is not in progress', ERROR_CODES.TEST_NOT_IN_PROGRESS)
        );
      return;
    }

    // technically this should never occur replace with logger when implementing logs
    if (test.testSubmissions.length > 1) {
      res
        .status(STATUS_CODES.CONFLICT)
        .json(
          errorJson(
            'Multiple submissions found for this user and test',
            ERROR_CODES.DUPLICATE_SUBMISSION
          )
        );
      return;
    }

    let testSubmission: { id: string; is_submitted: boolean } | null = null;

    if (test.testSubmissions.length === 0) {
      testSubmission = await prismaClient.testSubmission.create({
        data: {
          test_id,
          user_id,
        },
        select: { id: true, is_submitted: true },
      });
    } else {
      testSubmission = test.testSubmissions[0]; // as the length of the testSubmission is 1

      if (testSubmission.is_submitted) {
        res
          .status(STATUS_CODES.CONFLICT)
          .json(
            errorJson(
              'Submission has already been finalized',
              ERROR_CODES.SUBMISSION_ALREADY_FINALIZED
            )
          );
        return;
      }
    }

    const questionIds = answer.map((a): string => a.question_id);

    // NOTE: if transaction does not work remove this
    // TODO: find a way to improve below implementation using prisma docs
    await prismaClient.$transaction([
      // Delete previous answers for only the submitted question IDs
      prismaClient.testSubmissionAnswer.deleteMany({
        where: {
          test_submission_id: testSubmission.id,
          question_id: { in: questionIds },
        },
      }),
      //Add new answers
      prismaClient.testSubmissionAnswer.createMany({
        data: answer.map((a) => ({
          test_submission_id: testSubmission.id,
          question_id: a.question_id,
          selected_option_id: a.selected_option_id,
        })),
      }),
    ]);

    res
      .status(STATUS_CODES.UPDATE_SUCCESS)
      .json(
        successJson('Test Submission Saved Succesfully!', testSubmission.id)
      );
  } catch (error) {
    res
      .status(STATUS_CODES.UPDATE_FAILURE)
      .json(
        errorJson(
          'Failed to save test submission',
          ERROR_CODES.SUBMISSION_SAVE_FAILED
        )
      );
  }
};

export const endTestSubmission = async (
  req: AuthenticatedRequest,
  res: Response,
  test_submission_id: string
): Promise<void> => {
  if (!test_submission_id) {
    res
      .status(STATUS_CODES.BAD_REQUEST)
      .json(
        errorJson(
          'test_submission_id is required',
          ERROR_CODES.MISSING_REQUIRED_FIELDS
        )
      );
    return;
  }
  try {
    const testSubmission = await prismaClient.testSubmission.findFirst({
      where: { id: test_submission_id },
      select: {
        user_id: true,
        answers: {
          select: { selected_option_id: true, question_id: true },
        },
        test: {
          select: {
            testQuestions: {
              select: {
                id: true,
                marks: true,
                options: {
                  select: { is_correct: true, id: true },
                },
              },
            },
          },
        },
      },
    });

    if (!testSubmission) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(
          errorJson(
            'Test submission not found',
            ERROR_CODES.SUBMISSION_NOT_FOUND
          )
        );
      return;
    }
    if (
      req.user?.role_name === STUDENT_ROLE &&
      testSubmission.user_id !== req.user.user_id
    ) {
      res
        .status(STATUS_CODES.FORBIDDEN_REQUEST)
        .json(
          errorJson(
            'Forbidden: Students can only submit their own submissions',
            ERROR_CODES.FORBIDDEN
          )
        );
      return;
    }

    let score = 0;

    // map of correct answers
    const correctMap = new Map<string, Set<string>>();
    for (const question of testSubmission.test.testQuestions) {
      const correctSet = new Set<string>();
      for (const opt of question.options) {
        if (opt.is_correct) correctSet.add(opt.id);
      }
      correctMap.set(question.id, correctSet);
    }

    // map of the student’s selections
    const answerMap = new Map<string, Set<string>>();
    for (const studentAnswer of testSubmission.answers) {
      const qid = studentAnswer.question_id;
      const oid = studentAnswer.selected_option_id;

      if (!answerMap.has(qid)) {
        answerMap.set(qid, new Set());
      }

      answerMap.get(qid)!.add(oid);
    }

    //  Compute the score
    for (const question of testSubmission.test.testQuestions) {
      const correctAnswer = correctMap.get(question.id)!;
      const studentAnswer = answerMap.get(question.id);

      if (studentAnswer && setsAreEqual(correctAnswer, studentAnswer)) {
        score += question.marks;
      }
    }

    await prismaClient.testSubmission.update({
      where: { id: test_submission_id },
      data: { is_submitted: true, score: score },
    });

    res
      .status(STATUS_CODES.UPDATE_SUCCESS)
      .json(successJson('Test Submission Ended Succesfully!', 1));
  } catch (error) {
    res
      .status(STATUS_CODES.UPDATE_FAILURE)
      .json(
        errorJson(
          'Failed to finalize test submission',
          ERROR_CODES.SUBMISSION_SUBMIT_FAILED
        )
      );
  }
};

export const getUserScore = async (
  req: AuthenticatedRequest,
  res: Response,
  test_submission_id: string,
  studentId?: string
): Promise<void> => {
  try {
    if (!test_submission_id) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'test_submission_id query parameter is required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }
    const user = req.user!;
    const role = user.role_name;

    if (role === STUDENT_ROLE) {
      if (!studentId || studentId !== user.user_id) {
        res
          .status(STATUS_CODES.FORBIDDEN_REQUEST)
          .json(
            errorJson(
              'Forbidden: Students can only view their own scores',
              ERROR_CODES.FORBIDDEN
            )
          );
        return;
      }
    }

    const testSubmission = await prismaClient.testSubmission.findFirst({
      where: {
        id: test_submission_id,
        ...(role === STUDENT_ROLE && { user_id: user.user_id }),
      },
      select: { score: true },
    });

    if (!testSubmission) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(
          errorJson(
            'Test submission not found',
            ERROR_CODES.SUBMISSION_NOT_FOUND
          )
        );
      return;
    }

    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(successJson('Score calculated Succesfully!', testSubmission.score));
  } catch (error) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(
        errorJson(
          'Failed to fetch user score',
          ERROR_CODES.SUBMISSION_FETCH_FAILED
        )
      );
  }
};

function setsAreEqual<T>(a: Set<T>, b: Set<T>): boolean {
  if (a.size !== b.size) return false;
  for (const val of a) {
    if (!b.has(val)) return false;
  }
  return true;
}
