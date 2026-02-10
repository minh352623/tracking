import axios from "axios";

export type ReelDetailResponseData = {
    creator_id: string;
    upload_time: number;
    duration_ms: number | null;
    category: string[];
    tags: string[];
    language: string;
    sound_id: string;
    thumbnail_url: string;
    is_trending: boolean;
}

export type ReelDetailResponse = {
    code: number;
    timestamp: number;
    message: string;
    data: ReelDetailResponseData;
    success: boolean;
}

export async function getReelDetail(id: string): Promise<ReelDetailResponseData> {
    try {
        const url = process.env.REALS_GW;
        const basicAuth = process.env.REALS_BASIC_TOKEN;
        console.log(url, basicAuth)
        const response = await axios.get(`${url}/reels/dashboard/${id}/media`, {
            headers: {
                Authorization: `Basic ${basicAuth}`,
            },
        });
        return response.data.data || null;
    } catch (error) {
        console.error(error);
        return null;
    }
}

export async function getReelDuration(id: string): Promise<number> {
    try {
        const reel = await getReelDetail(id);
        return reel?.duration_ms || 0;
    } catch (error) {
        console.error(error);
        return 0;
    }
}
