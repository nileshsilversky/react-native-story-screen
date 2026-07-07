// utils/timeAgo.ts
import moment from 'moment';

export const timeAgoDisplay = (date?: string | Date): string => {
  if (!date) return '';

  const now = moment();
  const input = moment.utc(date);

  const diffInSeconds = now.diff(input, 'seconds');
  const diffInMinutes = now.diff(input, 'minutes');
  const diffInHours = now.diff(input, 'hours');
  const diffInDays = now.diff(input, 'days');
  const diffInWeeks = now.diff(input, 'weeks');

  if (diffInSeconds < 60) {
    return diffInSeconds <= 0 ? 'just now' : `${diffInSeconds} sec ago`;
  } else if (diffInMinutes < 60) {
    return `${diffInMinutes} min ago`;
  } else if (diffInHours < 24) {
    return `${diffInHours} hrs ago`;
  } else if (diffInDays < 7) {
    return `${diffInDays} day${diffInDays > 1 ? 's' : ''} ago`;
  } else {
    return `${diffInWeeks} week${diffInWeeks > 1 ? 's' : ''} ago`;
  }
};