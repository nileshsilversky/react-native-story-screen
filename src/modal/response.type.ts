export interface storiesPayload {
  id: number;
  title: string;
  cover_image: string;
  created_at: string;
  is_read: boolean;
  sequence: number;
  story_medias: storiesDetail[];
  lastPlayedSnapIndex?: number;
  isCompletelyVisible?: boolean;
  isCancelledAbruptly?: boolean;
}

export interface storiesDetail {
  id: number;
  media: string;
  type: string;
  button_text: string;
  redirect_screen: string;
  redirect_id: string;
  is_read: boolean;
  created_at: string;
  url: string;
}
