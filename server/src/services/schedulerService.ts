import GeneratedContent from "../models/GeneratedContent.js";
import ScheduledPost from "../models/SchedulePost.js";
import type { SocialPlatform } from "../models/User.js";
import {
  publishToLinkedIn,
  SocialPublishError,
} from "./linkedinServices.js";
import { publishToX } from "./xServices.js";

const POLL_INTERVAL_MS = 15_000;
let schedulerTimer: NodeJS.Timeout | null = null;
let isTickRunning = false;

const extractWorkerError = (err: unknown, fallback: string): string => {
  if (err instanceof SocialPublishError) return err.message;
  if (err instanceof Error) return err.message;
  return fallback;
};

export const processDueScheduledPosts = async (): Promise<void> => {
  if (isTickRunning) return;
  isTickRunning = true;

  try {
    while (true) {
      // Atomically claim one due pending job at a time
      const job = await ScheduledPost.findOneAndUpdate(
        {
          status: "pending",
          scheduledFor: { $lte: new Date() },
        },
        {
          $set: { status: "processing" },
          $inc: { attempts: 1 },
        },
        {
          sort: { scheduledFor: 1 },
          returnDocument: "after",
        }
      );

      if (!job) break;

      const userId = job.userId.toString();
      const contentId = job.contentId.toString();
      const content = await GeneratedContent.findOne({ _id: contentId, userId });

      if (!content) {
        job.status = "failed";
        job.lastError = "Associated generated content no longer exists.";
        job.processedAt = new Date();
        await job.save();
        continue;
      }

      const targetPlatforms: SocialPlatform[] = Array.from(
        new Set(job.platforms as SocialPlatform[])
      );

      let succeededCount = 0;
      let failedCount = 0;
      const errorMessages: string[] = [];

      for (const platform of targetPlatforms) {
        const currentStatus = content.platformStatus[platform]?.status;

        // Duplicate-publish protection
        if (currentStatus === "published") {
          succeededCount += 1;
          continue;
        }

        const locked = await GeneratedContent.findOneAndUpdate(
          {
            _id: contentId,
            userId,
            [`platformStatus.${platform}.status`]: {
              $nin: ["published", "publishing"],
            },
          },
          {
            $set: {
              [`platformStatus.${platform}.status`]: "publishing",
              [`platformStatus.${platform}.lastError`]: null,
            },
          },
          { returnDocument: "after" }
        );

        if (!locked) {
          failedCount += 1;
          errorMessages.push(`${platform}: could not acquire publish lock`);
          continue;
        }

        try {
          const activeImage =
            content.customImage || content.projectCardImage || null;

          const published =
            platform === "linkedin"
              ? await publishToLinkedIn({
                  userId,
                  caption: content.linkedinCaption,
                  hashtags: content.hashtags,
                  imagePath: activeImage,
                })
              : await publishToX({
                  userId,
                  text: content.xPost,
                });

          await GeneratedContent.updateOne(
            { _id: contentId, userId },
            {
              $set: {
                [`platformStatus.${platform}.status`]: "published",
                [`platformStatus.${platform}.platformPostId`]:
                  published.platformPostId,
                [`platformStatus.${platform}.publishedAt`]: new Date(),
                [`platformStatus.${platform}.lastError`]: null,
              },
            }
          );

          succeededCount += 1;
        } catch (err: unknown) {
          const msg = extractWorkerError(
            err,
            `Scheduled publish failed for ${platform}`
          );

          await GeneratedContent.updateOne(
            { _id: contentId, userId },
            {
              $set: {
                [`platformStatus.${platform}.status`]: "failed",
                [`platformStatus.${platform}.lastError`]: msg,
              },
              $inc: {
                [`platformStatus.${platform}.retryCount`]: 1,
              },
            }
          );

          failedCount += 1;
          errorMessages.push(`${platform}: ${msg}`);
        }
      }

      if (failedCount === 0) {
        job.status = "completed";
        job.lastError = null;
      } else if (succeededCount > 0) {
        job.status = "partial_failed";
        job.lastError = errorMessages.join(" | ");
      } else {
        job.status = "failed";
        job.lastError = errorMessages.join(" | ");
      }

      job.processedAt = new Date();
      await job.save();
    }
  } catch (err) {
    console.error("Scheduler worker error:", err);
  } finally {
    isTickRunning = false;
  }
};

export const startPublishScheduler = (): void => {
  if (schedulerTimer) return;

  // Run an initial check shortly after startup, then poll every 15s
  setTimeout(() => {
    void processDueScheduledPosts();
  }, 3_000);

  schedulerTimer = setInterval(() => {
    void processDueScheduledPosts();
  }, POLL_INTERVAL_MS);

  console.log("Background publish scheduler started (15s interval)");
};
