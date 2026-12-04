
const { CronJob } = require("cron");
const archiveOldMessages = require("./archiveMessages");

let isArchiving = false;

const startArchiveJob = () => {

    const job = new CronJob(
        "0 0 * * *",

        async () => {
            // Prevent overlapping archive jobs
            if (isArchiving) {
                console.log("Archive job is already running");
                return;
            }

            isArchiving = true;

            try {
                console.log("Starting nightly message archiving...");

                await archiveOldMessages();

            } catch (error) {
                console.log("Nightly archive job failed:", error);

            } finally {
                isArchiving = false;
            }
        },

        null,
        true,
        "Asia/Kolkata"
    );

    console.log("Message archive cron job started");

    return job;
};

module.exports = startArchiveJob;
