import { Request, Response, NextFunction } from 'express';
import { ERROR_CODES, STATUS_CODES } from '../utils/consts';
import { errorJson, successJson } from '../utils/common_funcs';
import { PredictByScoreRequest } from '../models/mhai_req_body';
import { prismaClient } from '../utils/database';

// WARN: ask bhaiya about this whether to throw error or not
// function checkScore(score: number): void {
//   if (score < 0 || score > 100) {
//     throw new Error('Invalid score');
//   }
// }

export async function predictCollegesByScore(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const reqBody: PredictByScoreRequest = req.body;

    if (
      !reqBody ||
      reqBody.score === undefined ||
      reqBody.year === undefined ||
      reqBody.university === undefined ||
      reqBody.branch === undefined ||
      reqBody.exam_type === undefined ||
      (reqBody.exam_type === 'MHT-CET' && !reqBody.caste)
    ) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'score, year, university, branch, exam_type, and caste (for non-JEE) are required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }
    if (
      typeof reqBody.score !== 'number' ||
      !Number.isFinite(reqBody.score) ||
      reqBody.score < 0 ||
      reqBody.score > 100
    ) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'score must be a number between 0 and 100',
            ERROR_CODES.INVALID_INPUT
          )
        );
      return;
    }
    if (!Number.isInteger(reqBody.year)) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(errorJson('year must be an integer', ERROR_CODES.INVALID_YEAR));
      return;
    }
    if (
      !['JEE', 'MHT-CET'].includes(reqBody.exam_type) ||
      typeof reqBody.university !== 'string' ||
      reqBody.university.trim().length === 0 ||
      typeof reqBody.branch !== 'string' ||
      reqBody.branch.trim().length === 0 ||
      (reqBody.exam_type !== 'JEE' &&
        ![
          'open',
          'sc',
          'st',
          'vjnt',
          'nt1',
          'nt2',
          'nt3',
          'obc',
          'tfws',
          'ews',
        ].includes(reqBody.caste))
    ) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'exam_type, caste, university, or branch is invalid',
            ERROR_CODES.INVALID_INPUT
          )
        );
      return;
    }

    // Validate score
    // checkScore(reqBody.score);

    // Build where clause
    const whereClause: any = {
      year: reqBody.year,
      university_name: reqBody.university,
      branch_name: reqBody.branch,
    };

    let sortingKey: string;

    if (reqBody.exam_type === 'JEE') {
      sortingKey = 'open';
      whereClause[sortingKey] = { lte: reqBody.score };
    } else {
      sortingKey = reqBody.caste;
      whereClause[sortingKey] = { lte: reqBody.score };
    }
    // console.log(whereClause, '\n', sortingKey);
    // Query database
    const colleges = await prismaClient.mhAiCollege.findMany({
      where: whereClause,
      orderBy: {
        [sortingKey]: 'desc',
      },
    });

    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(successJson('Colleges Fetched Successfully', colleges));
  } catch (error) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(
        errorJson(
          'Failed to fetch predicted colleges by score',
          ERROR_CODES.COLLEGE_FETCH_FAILED
        )
      );
  }
}

export async function predictCollegesByLocation(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const { district, year } = req.body;

    if (!district || year === undefined) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'district and year are required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }
    if (typeof year !== 'number' || !Number.isInteger(year)) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'year must be an integer',
            ERROR_CODES.INVALID_YEAR
          )
        );
      return;
    }
    if (typeof district !== 'string' || district.trim().length === 0) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(errorJson('district must be a non-empty string', ERROR_CODES.INVALID_INPUT));
      return;
    }

    // Get distinct college codes
    const distinctCodes = await prismaClient.mhAiCollege.groupBy({
      by: ['college_code'],
      where: {
        location: district,
        year: year,
      },
    });

    const collegeCodes = distinctCodes.map((code) => code.college_code);
    const colleges = await prismaClient.mhAiCollege.findMany({
      where: {
        college_code: {
          in: collegeCodes,
        },
        location: district,
        year: year,
      },
    });
    // console.log(distinctCodes);

    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(successJson('Colleges Fetched Successfully', colleges));
  } catch (error) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(
        errorJson(
          'Failed to fetch colleges by location',
          ERROR_CODES.COLLEGE_FETCH_FAILED
        )
      );
  }
}
